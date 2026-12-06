/**
 * @module Server
 * @description
 * Backend API for Ad Astra Clinical Triage, OPD Queue (SSE), e-Rx, Lab Explainer & Admin Console.
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { GoogleGenAI, Type } from '@google/genai';
import helmet from 'helmet';
import twilio from 'twilio';
import rateLimit from 'express-rate-limit';
import { randomBytes } from 'crypto';

import connectDB from './db.js';
import { seedHospitals } from './hospitalsSeed.js';
import User, { IMedicalProfile } from './models/User.js';
import Hospital from './models/Hospital.js';
import Booking, { IPrescription } from './models/Booking.js';
import Feedback from './models/Feedback.js';
import TriageReport from './models/TriageReport.js';
import AuditLog from './models/AuditLog.js';
import { encryptClinicalText, decryptClinicalText } from './utils/crypto.js';

// --- CONFIGURATION ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction && !process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET environment variable is not set.');
  process.exit(1);
}
const JWT_SECRET =
  process.env.JWT_SECRET ||
  (() => {
    const devSecret = randomBytes(32).toString('hex');
    console.warn('[DEV] JWT_SECRET not set. Using a temporary per-session secret.');
    return devSecret;
  })();

const cleanEnvVar = (val: string | undefined) =>
  val?.trim().replace(/^["']|["']$/g, '').replace(/;$/, '') || '';

const TWILIO_SID = cleanEnvVar(process.env.TWILIO_ACCOUNT_SID);
const TWILIO_AUTH = cleanEnvVar(process.env.TWILIO_AUTH_TOKEN);
const TWILIO_SERVICE_SID = cleanEnvVar(process.env.TWILIO_VERIFY_SERVICE_SID);
const TWILIO_FROM_NUMBER = cleanEnvVar(process.env.TWILIO_FROM_NUMBER);
const MY_VERIFIED_NUMBER = cleanEnvVar(process.env.MY_TWILIO_NUMBER);
const ALLOW_DEMO_OTP = !isProduction || process.env.ALLOW_DEMO_OTP === 'true';

const twilioClient = TWILIO_SID && TWILIO_AUTH ? twilio(TWILIO_SID, TWILIO_AUTH) : null;

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_FALLBACK_MODELS = Array.from(
  new Set([
    GEMINI_MODEL,
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.5-flash',
    'gemini-flash-latest',
  ])
);

const generateContentWithFallback = async (params: { contents: any; config?: any }) => {
  let lastError: any;
  for (const model of GEMINI_FALLBACK_MODELS) {
    try {
      return await ai.models.generateContent({
        model,
        contents: params.contents,
        ...(params.config ? { config: params.config } : {}),
      });
    } catch (err: any) {
      lastError = err;
      const status = err?.status;
      const msg = String(err?.message || '').toLowerCase();
      const isTransient =
        status === 503 ||
        status === 429 ||
        status === 404 ||
        status === 500 ||
        status === 502 ||
        msg.includes('fetch failed') ||
        msg.includes('timeout') ||
        msg.includes('econnreset');
      if (isTransient) {
        console.warn(`[Gemini] Model ${model} failed (${status || err?.message}), trying fallback...`);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
};

const ALLOWED_BOOKING_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const OPD_TIME_SLOTS = [
  '10:00 AM - 11:00 AM',
  '11:00 AM - 12:00 PM',
  '02:00 PM - 03:00 PM',
  '03:00 PM - 04:00 PM',
];
const MAX_SLOT_CAPACITY = Number(process.env.SLOT_CAPACITY || 10);

// --- REAL-TIME SSE QUEUE BUS ---
interface SSEClient {
  id: string;
  res: Response;
  user: UserPayload;
}
const sseClients = new Map<string, SSEClient>();

const broadcastQueueUpdate = (hospitalName: string, event: Record<string, any>) => {
  const payload = `event: queue_update\ndata: ${JSON.stringify({
    hospital: hospitalName,
    timestamp: new Date().toISOString(),
    ...event,
  })}\n\n`;

  for (const [id, client] of sseClients.entries()) {
    try {
      const relevant =
        client.user.role === 'PATIENT' ||
        !client.user.hospitalName ||
        client.user.hospitalName === hospitalName;
      if (relevant) {
        client.res.write(payload);
      }
    } catch {
      sseClients.delete(id);
    }
  }
};

// --- SMS NOTIFICATION HELPER ---
const sendNotificationSMS = async (phone: string, message: string) => {
  if (!/^\d{10}$/.test(phone)) return;
  if (twilioClient && TWILIO_FROM_NUMBER) {
    try {
      await twilioClient.messages.create({
        to: `+91${phone}`,
        from: TWILIO_FROM_NUMBER,
        body: message,
      });
      return;
    } catch (err) {
      console.warn('[SMS] Twilio delivery failed, falling back to log:', (err as Error).message);
    }
  }
  console.log(`[SMS NOTIFICATION -> +91${phone}] ${message}`);
};

// --- AUDIT LOGGING HELPER ---
const recordAudit = async (
  actor: UserPayload,
  action: string,
  resourceType: 'BOOKING' | 'PRESCRIPTION' | 'PROFILE' | 'TRIAGE' | 'DOCTOR' | 'FEEDBACK',
  resourceId: string,
  details?: string,
  hospitalName?: string
) => {
  try {
    await new AuditLog({
      actorPhone: actor.phone,
      actorName: actor.name,
      actorRole: actor.role,
      action,
      resourceType,
      resourceId,
      hospitalName: hospitalName || actor.hospitalName,
      details,
    }).save();
  } catch (err) {
    console.warn('Audit log write failed:', (err as Error).message);
  }
};

// --- SERIALIZERS (TRANSPARENT DECRYPTION AT READ) ---
const serializeBooking = (doc: any) => {
  const obj = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  if (obj.triageSummary) obj.triageSummary = decryptClinicalText(obj.triageSummary);
  if (obj.notes) obj.notes = decryptClinicalText(obj.notes);
  if (obj.prescription?.diagnosis) {
    obj.prescription = {
      ...obj.prescription,
      diagnosis: decryptClinicalText(obj.prescription.diagnosis),
    };
  }
  return obj;
};

const serializeReport = (doc: any) => {
  const obj = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  if (obj.explanation) obj.explanation = decryptClinicalText(obj.explanation);
  return obj;
};

const formatMedicalProfileForPrompt = (profile?: IMedicalProfile): string => {
  if (!profile) return 'No medical history on file.';
  const parts: string[] = [];
  if (profile.age) parts.push(`Age: ${profile.age}`);
  if (profile.sex) parts.push(`Sex: ${profile.sex}`);
  if (profile.bloodGroup) parts.push(`Blood Group: ${profile.bloodGroup}`);
  if (profile.allergies?.length) parts.push(`Known Allergies: ${profile.allergies.join(', ')}`);
  if (profile.chronicConditions?.length)
    parts.push(`Chronic Conditions: ${profile.chronicConditions.join(', ')}`);
  if (profile.medications?.length)
    parts.push(`Current Medications: ${profile.medications.join(', ')}`);
  return parts.length > 0 ? parts.join(' | ') : 'No medical history on file.';
};

// --- SEED DATA ---
const seedPresentationData = async () => {
  const defaultDocPass = process.env.SEED_DOCTOR_PASSWORD || 'doc123';
  const defaultAdminPass = process.env.SEED_ADMIN_PASSWORD || 'admin123';
  const docHash = await bcrypt.hash(defaultDocPass, 10);
  const adminHash = await bcrypt.hash(defaultAdminPass, 10);

  const staffAccounts = [
    {
      phone: '9999888877',
      email: 'rohan@delhi.gh',
      name: 'Dr. Rohan Mehra',
      role: 'DOCTOR' as const,
      hospitalName: 'District General Hospital, Delhi',
      specialty: 'Dermatology',
      passwordHash: docHash,
    },
    {
      phone: '9999888866',
      email: 'priya@delhi.gh',
      name: 'Dr. Priya Sharma',
      role: 'DOCTOR' as const,
      hospitalName: 'District General Hospital, Delhi',
      specialty: 'Cardiology',
      passwordHash: docHash,
    },
    {
      phone: '7777666655',
      email: 'admin@delhi.gh',
      name: 'Delhi Hospital Admin',
      role: 'HOSPITAL' as const,
      hospitalName: 'District General Hospital, Delhi',
      passwordHash: adminHash,
    },
    {
      phone: '8888777711',
      email: 'vikram@gurgaon.chc',
      name: 'Dr. Vikram Singh',
      role: 'DOCTOR' as const,
      hospitalName: 'Community Health Center, Gurgaon',
      specialty: 'General Medicine',
      passwordHash: docHash,
    },
    {
      phone: '7777111122',
      email: 'admin@gurgaon.chc',
      name: 'Gurgaon CHC Admin',
      role: 'HOSPITAL' as const,
      hospitalName: 'Community Health Center, Gurgaon',
      passwordHash: adminHash,
    },
  ];

  for (const account of staffAccounts) {
    await User.findOneAndUpdate(
      { phone: account.phone },
      {
        $set: {
          email: account.email,
          name: account.name,
          role: account.role,
          hospitalName: account.hospitalName,
          specialty: account.specialty,
        },
        $setOnInsert: {
          passwordHash: account.passwordHash,
        },
      },
      { upsert: true }
    );
    await User.updateOne(
      { phone: account.phone, passwordHash: { $exists: false } },
      { $set: { passwordHash: account.passwordHash } }
    );
  }
};

interface UserPayload {
  phone: string;
  name: string;
  role: 'PATIENT' | 'DOCTOR' | 'HOSPITAL';
  hospitalName?: string;
  specialty?: string;
  isGuest?: boolean;
}

interface AuthenticatedRequest extends Request {
  user?: UserPayload;
}

const generateBookingToken = () =>
  `A-${Math.floor(100 + Math.random() * 900)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

const getUserMedicalContext = async (phone: string, isGuest?: boolean): Promise<string> => {
  if (isGuest) return 'Guest patient — no stored medical history.';
  const u = await User.findOne({ phone }).select('medicalProfile').lean();
  return formatMedicalProfileForPrompt(u?.medicalProfile);
};

const describeSkinImage = async (base64ImageData: string, mimeType: string): Promise<string> => {
  const response = await generateContentWithFallback({
    contents: {
      parts: [
        { inlineData: { data: base64ImageData, mimeType } },
        {
          text: "Act as a clinical dermatologist. Closely examine this image. Identify: 1. Primary lesions, 2. Secondary markers, 3. Distribution. Provide a detailed, objective medical description for a doctor's review.",
        },
      ],
    },
  });
  return (
    response.text?.trim() ||
    'Inconclusive visual evidence — image may be unclear or non-dermatological.'
  );
};

const generateSkinConclusion = async (
  visualDescription: string,
  mcqAnswers: Record<string, string>,
  language: string,
  medicalContext: string
) => {
  const prompt = `Act as a clinical triage specialist for an Indian hospital OPD.
Visual description: "${visualDescription}".
Patient answers: ${JSON.stringify(mcqAnswers || {})}.
Patient medical profile: ${medicalContext}.
Respond strictly in language code: ${language || 'en'}.
Output strict JSON with:
- likelyCondition: primary likely condition
- conclusion: "MILD" or "SERIOUS"
- differentials: array of 2-3 objects { condition, likelihood ("High"|"Moderate"|"Low") }
- redFlags: array of 2-4 urgent warning signs ("Seek emergency care immediately if...")
- explanation: clear clinical summary (100+ words, accounting for patient profile/allergies if relevant)
- selfCareTips: array of practical actionable points (avoiding allergens if listed)
- doctorSuggestion: clinician recommendation naming a medical specialty (e.g., Dermatology, General Medicine).`;

  const response = await generateContentWithFallback({
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          likelyCondition: { type: Type.STRING },
          conclusion: { type: Type.STRING },
          differentials: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                condition: { type: Type.STRING },
                likelihood: { type: Type.STRING },
              },
              required: ['condition', 'likelihood'],
            },
          },
          redFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          explanation: { type: Type.STRING },
          selfCareTips: { type: Type.ARRAY, items: { type: Type.STRING } },
          doctorSuggestion: { type: Type.STRING },
        },
        required: ['likelyCondition', 'conclusion', 'explanation', 'doctorSuggestion'],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) throw new Error('EMPTY_AI_RESPONSE');
  return JSON.parse(rawText);
};

const analyzeLabReportImage = async (
  base64ImageData: string,
  mimeType: string,
  language: string,
  medicalContext: string
) => {
  const response = await generateContentWithFallback({
    contents: {
      parts: [
        { inlineData: { data: base64ImageData, mimeType } },
        {
          text: `Act as an experienced clinical pathologist & internal medicine physician reviewing a patient's lab report in India.
Patient medical profile: ${medicalContext}.
Respond in language code: ${language || 'en'}.
Extract all legible lab biomarkers and explain them clearly for the patient.
Output strict JSON with:
- likelyCondition: short panel summary title (e.g., "Elevated Fasting Glucose & Borderline Lipids" or "Normal Complete Blood Count")
- conclusion: "MILD" (all normal or minor out-of-range) or "SERIOUS" (significantly abnormal or critical values needing prompt physician review)
- labMarkers: array of extracted markers { name, value, unit, referenceRange, status ("NORMAL"|"HIGH"|"LOW"|"CRITICAL"), note }
- redFlags: array of urgent symptoms/signs to watch for based on these values
- explanation: plain-language clinical explanation (100+ words)
- selfCareTips: array of practical next steps/lifestyle prep before seeing a doctor
- doctorSuggestion: recommended specialty (e.g., General Medicine, Endocrinology, Cardiology, Hematology, Nephrology).`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          likelyCondition: { type: Type.STRING },
          conclusion: { type: Type.STRING },
          labMarkers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                value: { type: Type.STRING },
                unit: { type: Type.STRING },
                referenceRange: { type: Type.STRING },
                status: { type: Type.STRING },
                note: { type: Type.STRING },
              },
              required: ['name', 'value', 'status'],
            },
          },
          redFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          explanation: { type: Type.STRING },
          selfCareTips: { type: Type.ARRAY, items: { type: Type.STRING } },
          doctorSuggestion: { type: Type.STRING },
        },
        required: ['likelyCondition', 'conclusion', 'explanation', 'doctorSuggestion', 'labMarkers'],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) throw new Error('EMPTY_AI_RESPONSE');
  return JSON.parse(rawText);
};

const saveTriageReport = async (
  userPhone: string,
  source: 'skin' | 'symptoms' | 'lab',
  data: any,
  language: string,
  thumbnailDataUrl?: string
) => {
  try {
    const doc = await new TriageReport({
      userPhone,
      source,
      conclusion: data.conclusion === 'SERIOUS' ? 'SERIOUS' : 'MILD',
      likelyCondition: data.likelyCondition || 'Clinical Assessment',
      differentials: Array.isArray(data.differentials) ? data.differentials.slice(0, 5) : undefined,
      redFlags: Array.isArray(data.redFlags) ? data.redFlags.slice(0, 6) : undefined,
      explanation: encryptClinicalText(data.explanation || '') || '',
      selfCareTips: Array.isArray(data.selfCareTips) ? data.selfCareTips : undefined,
      doctorSuggestion: data.doctorSuggestion,
      labMarkers: Array.isArray(data.labMarkers) ? data.labMarkers : undefined,
      thumbnailDataUrl:
        typeof thumbnailDataUrl === 'string' && thumbnailDataUrl.length < 150000
          ? thumbnailDataUrl
          : undefined,
      language,
    }).save();
    return String(doc._id);
  } catch (err) {
    console.warn('Could not persist triage report:', (err as Error).message);
    return undefined;
  }
};

const startServer = async () => {
  try {
    await connectDB();
    await seedPresentationData();
    await seedHospitals();

    const app = express();
    app.use(helmet() as any);

    const allowedOrigins: string[] = [
      'http://localhost:5173',
      'http://localhost:3000',
      'http://localhost:4173',
      'http://localhost',
      'https://localhost',
      'capacitor://localhost',
    ];
    if (process.env.FRONTEND_URL) allowedOrigins.push(process.env.FRONTEND_URL.trim());
    if (process.env.ALLOWED_ORIGINS) {
      process.env.ALLOWED_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean)
        .forEach((o) => allowedOrigins.push(o));
    }

    app.use(
      cors({
        origin: (origin, callback) => {
          if (!origin || origin === 'null') return callback(null, true);
          if (
            allowedOrigins.includes(origin) ||
            origin.startsWith('http://192.168.') ||
            origin.startsWith('http://10.') ||
            origin.endsWith('.ngrok-free.app') ||
            origin.endsWith('.ngrok-free.dev')
          ) {
            return callback(null, true);
          }
          callback(new Error(`CORS policy does not allow origin: ${origin}`));
        },
        credentials: true,
      }) as any
    );

    app.use(express.json({ limit: '10mb' }) as any);

    // --- HEALTH CHECK ---
    const healthHandler = (_req: Request, res: Response) => {
      res.json({ status: 'ok', service: 'ad-astra-api', timestamp: new Date().toISOString() });
    };
    app.get('/health', healthHandler);
    app.get('/api/health', healthHandler);

    // --- AUTH MIDDLEWARE ---
    const authMiddleware = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Unauthorized: Missing Token' });
      }
      try {
        req.user = jwt.verify(authHeader.split(' ')[1], JWT_SECRET) as UserPayload;
        next();
      } catch {
        return res.status(401).json({ message: 'Unauthorized: Invalid or Expired Token' });
      }
    };

    const requireRoles = (...roles: Array<UserPayload['role']>) => {
      return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
        if (!req.user || !roles.includes(req.user.role)) {
          return res.status(403).json({ message: 'Forbidden: Insufficient permissions.' });
        }
        next();
      };
    };

    // --- RATE LIMITERS ---
    const staffLoginRateLimit = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      message: { message: 'Too many login attempts. Please wait before trying again.' },
      standardHeaders: true,
      legacyHeaders: false,
    });
    const otpRateLimit = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      message: { message: 'Too many OTP requests. Please wait a few minutes before retrying.' },
      standardHeaders: true,
      legacyHeaders: false,
    });
    const authRateLimit = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      message: { message: 'Too many authentication attempts. Please wait before trying again.' },
      standardHeaders: true,
      legacyHeaders: false,
    });
    const aiRateLimit = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      message: { message: 'Too many AI requests. Please wait a moment and try again.' },
      standardHeaders: true,
      legacyHeaders: false,
    });

    // --- REAL-TIME SSE QUEUE STREAM ---
    app.get('/api/events/queue', (req: Request, res: Response) => {
      const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
      const headerToken = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : '';
      const token = queryToken || headerToken;
      if (!token) return res.status(401).json({ message: 'Unauthorized' });

      let decoded: UserPayload;
      try {
        decoded = jwt.verify(token, JWT_SECRET) as UserPayload;
      } catch {
        return res.status(401).json({ message: 'Invalid token' });
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const clientId = randomBytes(8).toString('hex');
      sseClients.set(clientId, { id: clientId, res, user: decoded });
      res.write(`event: connected\ndata: ${JSON.stringify({ status: 'live' })}\n\n`);

      const heartbeat = setInterval(() => {
        try {
          res.write(': heartbeat\n\n');
        } catch {
          clearInterval(heartbeat);
          sseClients.delete(clientId);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        sseClients.delete(clientId);
      });
    });

    // --- AUTH ROUTES ---
    app.post('/api/auth/request-otp', otpRateLimit as any, async (req: Request, res: Response) => {
      const { phone } = req.body;
      if (!phone || !/^\d{10}$/.test(String(phone).trim())) {
        return res.status(400).json({ message: 'Please enter a valid 10-digit mobile number.' });
      }
      const cleanPhone = String(phone).trim();
      try {
        const existing = await User.findOne({ phone: cleanPhone });
        if (existing && existing.role !== 'PATIENT') {
          return res.status(403).json({
            message: 'This number belongs to a staff account. Please use the Doctor or Hospital login portal.',
          });
        }
        if (cleanPhone === MY_VERIFIED_NUMBER && twilioClient && TWILIO_SERVICE_SID) {
          await twilioClient.verify.v2
            .services(TWILIO_SERVICE_SID)
            .verifications.create({ to: `+91${cleanPhone}`, channel: 'sms' });
          return res.json({ message: 'Verification code sent via SMS.' });
        }
        if (!ALLOW_DEMO_OTP) {
          return res.status(503).json({ message: 'SMS verification service is unavailable for this number.' });
        }
        console.log(`[DEMO OTP] Verification code 123456 enabled for ${cleanPhone}`);
        return res.json({ message: 'Verification code generated (Demo Mode).' });
      } catch (err) {
        console.error('OTP send error:', err);
        res.status(500).json({ message: 'Could not send verification code.' });
      }
    });

    app.post('/api/auth/login-patient', authRateLimit as any, async (req: Request, res: Response) => {
      const { phone, otp, name } = req.body;
      const cleanPhone = String(phone || '').trim();
      const cleanOtp = String(otp || '').trim();
      if (!/^\d{10}$/.test(cleanPhone)) {
        return res.status(400).json({ message: 'A valid 10-digit mobile number is required.' });
      }
      if (!/^\d{6}$/.test(cleanOtp)) {
        return res.status(400).json({ message: 'Please enter a valid 6-digit verification code.' });
      }

      try {
        const existingUser = await User.findOne({ phone: cleanPhone });
        if (existingUser && existingUser.role !== 'PATIENT') {
          return res.status(403).json({
            message: 'This mobile number is registered to a staff portal. Please sign in as Doctor or Hospital Admin.',
          });
        }

        let verified = false;
        if (cleanPhone === MY_VERIFIED_NUMBER && twilioClient && TWILIO_SERVICE_SID) {
          const check = await twilioClient.verify.v2
            .services(TWILIO_SERVICE_SID)
            .verificationChecks.create({ to: `+91${cleanPhone}`, code: cleanOtp });
          verified = check.status === 'approved';
        } else if (ALLOW_DEMO_OTP) {
          verified = cleanOtp === '123456';
        }

        if (!verified) return res.status(401).json({ message: 'Invalid verification code.' });

        const displayName =
          typeof name === 'string' && name.trim()
            ? name.trim()
            : existingUser?.name || `Patient ${cleanPhone.slice(-4)}`;

        const user = await User.findOneAndUpdate(
          { phone: cleanPhone },
          { name: displayName, role: 'PATIENT', lastLogin: new Date(), isOnline: true },
          { upsert: true, new: true }
        );

        const token = jwt.sign(
          { phone: user.phone, name: user.name, role: user.role },
          JWT_SECRET,
          { expiresIn: '7d' }
        );
        res.json({
          token,
          user: {
            name: user.name,
            phone: user.phone,
            role: user.role,
            medicalProfile: user.medicalProfile || {},
          },
        });
      } catch (err) {
        console.error('Patient auth error:', err);
        res.status(500).json({ message: 'Authentication failed.' });
      }
    });

    app.post('/api/auth/login-staff', staffLoginRateLimit as any, async (req: Request, res: Response) => {
      const { email, password, role } = req.body;
      if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ message: 'User ID and password are required.' });
      }

      try {
        const user = await User.findOne({ email: email.trim().toLowerCase() });
        if (!user || !user.passwordHash) {
          return res.status(401).json({ message: 'Invalid ID or Password.' });
        }
        const passwordMatches = await bcrypt.compare(password, user.passwordHash);
        if (!passwordMatches) {
          return res.status(401).json({ message: 'Invalid ID or Password.' });
        }
        if (role && user.role !== role) {
          return res.status(403).json({
            message: `This account is registered under the ${user.role} portal. Please select the matching access role.`,
          });
        }

        user.lastLogin = new Date();
        user.isOnline = true;
        await user.save();

        const tokenPayload: UserPayload = {
          phone: user.phone,
          name: user.name,
          role: user.role,
          hospitalName: user.hospitalName,
          specialty: user.specialty,
        };
        const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: '7d' });

        return res.json({
          token,
          user: { ...tokenPayload, medicalProfile: user.medicalProfile || {} },
        });
      } catch (err) {
        console.error('Staff login error:', err);
        return res.status(500).json({ message: 'Authentication failed.' });
      }
    });

    app.post('/api/auth/guest', authRateLimit as any, async (_req: Request, res: Response) => {
      const guestPhone = `GUEST_${randomBytes(4).toString('hex')}`;
      const token = jwt.sign(
        { phone: guestPhone, name: 'Guest Patient', role: 'PATIENT', isGuest: true },
        JWT_SECRET,
        { expiresIn: '2h' }
      );
      res.json({
        token,
        user: { name: 'Guest Patient', phone: guestPhone, role: 'PATIENT', isGuest: true },
      });
    });

    app.post('/api/auth/logout', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (req.user && !req.user.isGuest) {
          await User.findOneAndUpdate(
            { phone: req.user.phone },
            { lastLogout: new Date(), isOnline: false }
          );
        }
        res.json({ message: 'Logged out' });
      } catch (err) {
        console.error('Logout error:', err);
        res.status(500).json({ message: 'Failed to log out cleanly.' });
      }
    });

    // --- PROFILE & CLINICAL HEALTH RECORD ROUTES ---
    app.get('/api/profile', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      if (req.user?.isGuest) {
        return res.json({ user: req.user });
      }
      try {
        const user = await User.findOne({ phone: req.user!.phone }).select('-passwordHash -otp -otpExpires').lean();
        if (!user) return res.status(404).json({ message: 'User not found.' });
        res.json({ user });
      } catch (err) {
        console.error('Get profile error:', err);
        res.status(500).json({ message: 'Failed to fetch profile.' });
      }
    });

    app.put('/api/profile', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      if (req.user?.isGuest) {
        return res.status(403).json({ message: 'Guest accounts cannot update profile details.' });
      }

      const { name, phone, medicalProfile } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Name cannot be empty.' });
      }
      if (!phone || !/^\d{10}$/.test(String(phone).trim())) {
        return res.status(400).json({ message: 'A valid 10-digit phone number is required.' });
      }

      const oldPhone = req.user!.phone;
      const newPhone = String(phone).trim();
      const cleanName = name.trim();

      const sanitizeList = (arr: any): string[] =>
        Array.isArray(arr)
          ? arr
              .map((x) => String(x).trim())
              .filter(Boolean)
              .slice(0, 20)
          : [];

      const updateFields: Record<string, any> = { name: cleanName, phone: newPhone };
      if (medicalProfile && typeof medicalProfile === 'object') {
        const ageNum =
          medicalProfile.age !== '' && medicalProfile.age !== undefined && medicalProfile.age !== null
            ? Number(medicalProfile.age)
            : undefined;
        const cleanAbha = typeof medicalProfile.abhaId === 'string'
          ? medicalProfile.abhaId.replace(/[^\d-]/g, '').slice(0, 17)
          : undefined;
        updateFields.medicalProfile = {
          ...(ageNum !== undefined && !Number.isNaN(ageNum) && ageNum >= 0 && ageNum <= 130
            ? { age: ageNum }
            : {}),
          ...(['Male', 'Female', 'Other'].includes(medicalProfile.sex)
            ? { sex: medicalProfile.sex }
            : {}),
          ...(typeof medicalProfile.bloodGroup === 'string' && medicalProfile.bloodGroup.trim()
            ? { bloodGroup: medicalProfile.bloodGroup.trim().slice(0, 5) }
            : {}),
          allergies: sanitizeList(medicalProfile.allergies),
          chronicConditions: sanitizeList(medicalProfile.chronicConditions),
          medications: sanitizeList(medicalProfile.medications),
          ...(cleanAbha ? { abhaId: cleanAbha } : {}),
        };
      }

      try {
        if (newPhone !== oldPhone) {
          const conflict = await User.findOne({ phone: newPhone });
          if (conflict) {
            return res.status(409).json({ message: 'This mobile number is already registered to another account.' });
          }
        }

        const updatedUser = await User.findOneAndUpdate(
          { phone: oldPhone },
          { $set: updateFields },
          { new: true }
        );

        if (!updatedUser) {
          return res.status(404).json({ message: 'User account not found.' });
        }

        if (newPhone !== oldPhone) {
          await Promise.all([
            Booking.updateMany({ userPhone: oldPhone }, { $set: { userPhone: newPhone } }),
            Feedback.updateMany({ userPhone: oldPhone }, { $set: { userPhone: newPhone } }),
            TriageReport.updateMany({ userPhone: oldPhone }, { $set: { userPhone: newPhone } }),
          ]);
        }

        await recordAudit(req.user!, 'UPDATE_PROFILE', 'PROFILE', updatedUser.phone, 'Updated profile / clinical health record');

        const tokenPayload: UserPayload = {
          phone: updatedUser.phone,
          name: updatedUser.name,
          role: updatedUser.role,
          hospitalName: updatedUser.hospitalName,
          specialty: updatedUser.specialty,
        };
        const newToken = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: '7d' });

        return res.json({
          user: { ...tokenPayload, medicalProfile: updatedUser.medicalProfile || {} },
          token: newToken,
        });
      } catch (err: any) {
        if (err?.code === 11000) {
          return res.status(409).json({ message: 'This mobile number is already in use.' });
        }
        console.error('Profile update error:', err);
        return res.status(500).json({ message: 'Failed to update profile.' });
      }
    });

    // --- AI ROUTES ---
    app.use('/api/ai', aiRateLimit as any);

    app.post('/api/ai/describe-skin-image', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { base64ImageData, mimeType } = req.body;
      if (!base64ImageData || typeof base64ImageData !== 'string') {
        return res.status(400).json({ message: 'Image data is required.' });
      }
      const safeMime = ALLOWED_MIME_TYPES.includes(mimeType) ? mimeType : 'image/jpeg';
      try {
        const description = await describeSkinImage(base64ImageData, safeMime);
        res.json({ description });
      } catch (err) {
        console.error('Vision analysis error:', err);
        res.status(500).json({ message: 'Vision analysis failed. Please try again.' });
      }
    });

    app.post('/api/ai/get-skin-conclusion', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { visualDescription, mcqAnswers, language, thumbnailDataUrl } = req.body;
      if (!visualDescription || typeof visualDescription !== 'string') {
        return res.status(400).json({ message: 'Visual description is required.' });
      }
      try {
        const medicalContext = await getUserMedicalContext(req.user!.phone, req.user!.isGuest);
        const result = await generateSkinConclusion(
          visualDescription,
          mcqAnswers || {},
          language || 'en',
          medicalContext
        );
        const reportId = await saveTriageReport(
          req.user!.phone,
          'skin',
          result,
          language || 'en',
          thumbnailDataUrl
        );
        res.json({ ...result, reportId, source: 'skin' });
      } catch (err: any) {
        if (err?.message === 'EMPTY_AI_RESPONSE') {
          return res.status(502).json({ message: 'AI returned an empty conclusion. Please try again.' });
        }
        if (err instanceof SyntaxError) {
          return res.status(502).json({ message: 'AI returned malformed data. Please try again.' });
        }
        console.error('Skin conclusion error:', err);
        res.status(500).json({ message: 'Triage processing error.' });
      }
    });

    app.post('/api/ai/analyze-skin', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { base64ImageData, mimeType, mcqAnswers, language, thumbnailDataUrl } = req.body;
      if (!base64ImageData || typeof base64ImageData !== 'string') {
        return res.status(400).json({ message: 'Image data is required.' });
      }
      const safeMime = ALLOWED_MIME_TYPES.includes(mimeType) ? mimeType : 'image/jpeg';
      try {
        const medicalContext = await getUserMedicalContext(req.user!.phone, req.user!.isGuest);
        const description = await describeSkinImage(base64ImageData, safeMime);
        const conclusion = await generateSkinConclusion(
          description,
          mcqAnswers || {},
          language || 'en',
          medicalContext
        );
        const reportId = await saveTriageReport(
          req.user!.phone,
          'skin',
          conclusion,
          language || 'en',
          thumbnailDataUrl
        );
        res.json({ ...conclusion, reportId, source: 'skin' });
      } catch (err) {
        console.error('Combined skin analysis error:', err);
        res.status(500).json({ message: 'Skin analysis failed. Please try again.' });
      }
    });

    app.post('/api/ai/analyze-lab', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { base64ImageData, mimeType, language } = req.body;
      if (!base64ImageData || typeof base64ImageData !== 'string') {
        return res.status(400).json({ message: 'Lab report image data is required.' });
      }
      const safeMime = ALLOWED_MIME_TYPES.includes(mimeType) ? mimeType : 'image/jpeg';
      try {
        const medicalContext = await getUserMedicalContext(req.user!.phone, req.user!.isGuest);
        const result = await analyzeLabReportImage(
          base64ImageData,
          safeMime,
          language || 'en',
          medicalContext
        );
        const reportId = await saveTriageReport(req.user!.phone, 'lab', result, language || 'en');
        res.json({ ...result, reportId, source: 'lab' });
      } catch (err: any) {
        if (err?.message === 'EMPTY_AI_RESPONSE') {
          return res.status(502).json({ message: 'Could not read the lab report. Please upload a sharper image.' });
        }
        console.error('Lab analysis error:', err);
        res.status(500).json({ message: 'Lab report analysis failed. Please try again.' });
      }
    });

    app.post('/api/ai/chat', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { message, language = 'en', history = [] } = req.body;
      if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ message: 'Message text is required.' });
      }
      try {
        const medicalContext = await getUserMedicalContext(req.user!.phone, req.user!.isGuest);
        const validHistory = Array.isArray(history)
          ? history
              .filter(
                (turn: any) =>
                  turn &&
                  (turn.role === 'user' || turn.role === 'model') &&
                  Array.isArray(turn.parts) &&
                  turn.parts.length > 0
              )
              .map((turn: any) => ({ role: turn.role, parts: turn.parts }))
          : [];

        if (validHistory.length > 0 && validHistory[0].role === 'model') {
          validHistory.unshift({
            role: 'user',
            parts: [{ text: 'Hello, start our medical triage session.' }],
          });
        }

        const contents = [...validHistory, { role: 'user', parts: [{ text: message.trim() }] }];
        const response = await generateContentWithFallback({
          contents,
          config: {
            systemInstruction: `You are a clinical medical triage assistant helping an Indian patient.
Respond strictly in language code: ${language}.
Patient Medical Profile: ${medicalContext}.

RULES:
1. Be concise, clear, and empathetic.
2. CRITICAL SAFETY: If the patient's message in ANY language describes an active life-threatening emergency (severe chest pain, stroke signs, severe difficulty breathing, uncontrolled bleeding, unconsciousness, active seizure, self-harm/suicide), immediately set "isEmergency": true and advise calling 102/112 immediately. Do NOT set isEmergency=true if they explicitly deny having those symptoms.
3. Ask ONE focused clinical follow-up question at a time.
4. Once you have sufficient clinical context (typically 3-4 turns), populate "triageResult" with likelyCondition, conclusion ("MILD" or "SERIOUS"), differentials (2-3 objects { condition, likelihood }), redFlags (2-4 emergency warning signs), explanation, selfCareTips, and doctorSuggestion (naming a specialty like General Medicine, Dermatology, Cardiology, Orthopedics, Neurology, ENT, Pediatrics, Gastroenterology, Pulmonology).
5. Provide 2-4 concise quick-reply buttons in "suggestions".`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                isEmergency: { type: Type.BOOLEAN },
                suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                triageResult: {
                  type: Type.OBJECT,
                  properties: {
                    likelyCondition: { type: Type.STRING },
                    conclusion: { type: Type.STRING },
                    differentials: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          condition: { type: Type.STRING },
                          likelihood: { type: Type.STRING },
                        },
                        required: ['condition', 'likelihood'],
                      },
                    },
                    redFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
                    explanation: { type: Type.STRING },
                    selfCareTips: { type: Type.ARRAY, items: { type: Type.STRING } },
                    doctorSuggestion: { type: Type.STRING },
                  },
                },
              },
              required: ['text'],
            },
          },
        });
        const rawChat = response.text?.trim();
        if (!rawChat) {
          return res.status(502).json({ message: 'AI returned an empty response. Please try again.' });
        }
        try {
          const parsed = JSON.parse(rawChat);
          if (parsed.triageResult) {
            const reportId = await saveTriageReport(
              req.user!.phone,
              'symptoms',
              parsed.triageResult,
              language
            );
            parsed.triageResult.reportId = reportId;
            parsed.triageResult.source = 'symptoms';
          }
          res.json(parsed);
        } catch {
          res.status(502).json({ message: 'AI response could not be parsed. Please try again.' });
        }
      } catch (err) {
        console.error('AI Chat Error:', err);
        res.status(500).json({ message: 'Chat AI failed to process request.' });
      }
    });

    // --- SAVED TRIAGE REPORTS ---
    app.get('/api/triage-reports', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      try {
        const reports = await TriageReport.find({ userPhone: req.user!.phone })
          .sort({ createdAt: -1 })
          .limit(30);
        res.json(reports.map(serializeReport));
      } catch (err) {
        console.error('Fetch triage reports error:', err);
        res.status(500).json({ message: 'Failed to load triage history.' });
      }
    });

    app.delete('/api/triage-reports/:id', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      try {
        const deleted = await TriageReport.findOneAndDelete({
          _id: req.params.id,
          userPhone: req.user!.phone,
        });
        if (!deleted) return res.status(404).json({ message: 'Report not found.' });
        res.json({ message: 'Deleted' });
      } catch (err) {
        console.error('Delete report error:', err);
        res.status(500).json({ message: 'Failed to delete report.' });
      }
    });

    // --- SLOT AVAILABILITY ---
    app.get('/api/slots', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const hospital = String(req.query.hospital || '').trim();
      const dateISO = String(req.query.dateISO || '').trim();
      const doctorName = String(req.query.doctorName || '').trim();

      if (!hospital || !dateISO) {
        return res.status(400).json({ message: 'hospital and dateISO are required.' });
      }

      try {
        const filter: Record<string, any> = {
          hospital,
          dateISO,
          status: { $ne: 'CANCELLED' },
        };
        if (doctorName) filter.doctorName = doctorName;

        const existing = await Booking.find(filter).select('time').lean();
        const counts = new Map<string, number>();
        for (const b of existing) {
          counts.set(b.time, (counts.get(b.time) || 0) + 1);
        }

        const slots = OPD_TIME_SLOTS.map((time) => {
          const booked = counts.get(time) || 0;
          const remaining = Math.max(0, MAX_SLOT_CAPACITY - booked);
          return {
            time,
            booked,
            capacity: MAX_SLOT_CAPACITY,
            remaining,
            available: remaining > 0,
          };
        });

        res.json({ slots });
      } catch (err) {
        console.error('Slots error:', err);
        res.status(500).json({ message: 'Failed to check slot availability.' });
      }
    });

    // --- BOOKING & QUEUE ROUTES ---
    app.get('/api/bookings', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { role, phone, name, hospitalName } = req.user!;
        let filter: Record<string, any> = {};
        if (role === 'PATIENT') filter = { userPhone: phone };
        else if (role === 'DOCTOR') filter = { hospital: hospitalName, doctorName: name };
        else if (role === 'HOSPITAL') filter = { hospital: hospitalName };
        const bookings = await Booking.find(filter).sort({ _id: -1 });
        res.json(bookings.map(serializeBooking));
      } catch (err) {
        console.error('Get bookings error:', err);
        res.status(500).json({ message: 'Failed to fetch bookings.' });
      }
    });

    app.get('/api/bookings/:token/queue-status', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      try {
        const booking = await Booking.findOne({ token: req.params.token }).lean();
        if (!booking) return res.status(404).json({ message: 'Booking not found.' });
        if (req.user!.role === 'PATIENT' && booking.userPhone !== req.user!.phone) {
          return res.status(403).json({ message: 'Forbidden.' });
        }

        const queueFilter: Record<string, any> = {
          hospital: booking.hospital,
          status: { $in: ['PENDING', 'IN_PROGRESS'] },
        };
        if (booking.dateISO) queueFilter.dateISO = booking.dateISO;
        if (booking.doctorName) queueFilter.doctorName = booking.doctorName;

        const queue = await Booking.find(queueFilter).sort({ _id: 1 }).select('token status').lean();
        const inProgress = queue.find((q) => q.status === 'IN_PROGRESS');
        const nowServing = inProgress?.token || queue[0]?.token || booking.token;
        const myIndex = queue.findIndex((q) => q.token === booking.token);
        const patientsAhead = myIndex > 0 ? myIndex : 0;

        res.json({
          token: booking.token,
          status: booking.status,
          nowServing,
          patientsAhead,
          estimatedWaitMinutes: booking.status === 'IN_PROGRESS' ? 0 : patientsAhead * 12,
          totalActive: queue.length,
        });
      } catch (err) {
        console.error('Queue status error:', err);
        res.status(500).json({ message: 'Failed to compute queue status.' });
      }
    });

    app.patch(
      '/api/bookings/:token',
      authMiddleware,
      requireRoles('DOCTOR', 'HOSPITAL'),
      async (req: AuthenticatedRequest, res: Response) => {
        const { token } = req.params;
        const { status, notes, prescription } = req.body;

        if (status !== undefined && !ALLOWED_BOOKING_STATUSES.includes(status)) {
          return res.status(400).json({ message: 'Invalid booking status value.' });
        }

        try {
          const existing = await Booking.findOne({ token });
          if (!existing) return res.status(404).json({ message: 'Booking not found.' });

          if (req.user!.hospitalName && existing.hospital !== req.user!.hospitalName) {
            return res.status(403).json({ message: 'Forbidden: Booking belongs to another facility.' });
          }
          if (req.user!.role === 'DOCTOR' && existing.doctorName && existing.doctorName !== req.user!.name) {
            return res.status(403).json({ message: 'Forbidden: Booking is assigned to another clinician.' });
          }

          const updateFields: Record<string, any> = {};
          if (status !== undefined) updateFields.status = status;
          if (notes !== undefined && typeof notes === 'string') {
            updateFields.notes = encryptClinicalText(notes) || '';
          }

          if (prescription && typeof prescription === 'object') {
            const cleanMeds = Array.isArray(prescription.medications)
              ? prescription.medications
                  .filter((m: any) => m && m.name && String(m.name).trim())
                  .map((m: any) => ({
                    name: String(m.name).trim(),
                    dosage: String(m.dosage || '').trim() || 'As directed',
                    frequency: String(m.frequency || '').trim() || 'Once daily',
                    duration: String(m.duration || '').trim() || '5 days',
                    instructions: m.instructions ? String(m.instructions).trim() : undefined,
                  }))
              : [];
            const cleanLabs = Array.isArray(prescription.labTests)
              ? prescription.labTests.map((t: any) => String(t).trim()).filter(Boolean)
              : [];
            const rx: IPrescription = {
              diagnosis: prescription.diagnosis
                ? encryptClinicalText(String(prescription.diagnosis).trim())
                : undefined,
              medications: cleanMeds,
              labTests: cleanLabs,
              followUpDate: prescription.followUpDate
                ? String(prescription.followUpDate).trim()
                : undefined,
              prescribedBy: req.user!.name,
              prescribedAt: new Date().toISOString(),
            };
            updateFields.prescription = rx;
          }

          const booking = await Booking.findOneAndUpdate(
            { token },
            { $set: updateFields },
            { new: true, runValidators: true }
          );

          await recordAudit(
            req.user!,
            prescription ? 'SAVE_PRESCRIPTION' : 'UPDATE_BOOKING_STATUS',
            prescription ? 'PRESCRIPTION' : 'BOOKING',
            token,
            `Status=${status || existing.status}`
          );

          if (status === 'IN_PROGRESS' && existing.status !== 'IN_PROGRESS') {
            sendNotificationSMS(
              existing.phone,
              `Ad Astra OPD: Token ${token} is now being called for consultation with ${existing.doctorName || 'your clinician'} at ${existing.hospital}.`
            );
          } else if (status === 'COMPLETED' && existing.status !== 'COMPLETED') {
            sendNotificationSMS(
              existing.phone,
              `Ad Astra OPD: Your consultation (Token ${token}) is complete. View your e-Prescription in Appointment History.`
            );
          }

          broadcastQueueUpdate(existing.hospital, { type: 'STATUS_UPDATED', token, status: booking?.status });
          res.json(serializeBooking(booking));
        } catch (err) {
          console.error('Update booking status error:', err);
          res.status(500).json({ message: 'Failed to update status.' });
        }
      }
    );

    app.patch('/api/bookings/:token/reschedule', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { token } = req.params;
      const { date, dateISO, time } = req.body;
      if (!date || !time) {
        return res.status(400).json({ message: 'New date and time are required.' });
      }
      try {
        const booking = await Booking.findOne({ token });
        if (!booking) return res.status(404).json({ message: 'Booking not found.' });

        if (req.user!.role === 'PATIENT' && booking.userPhone !== req.user!.phone) {
          return res.status(403).json({ message: 'You are not authorised to reschedule this booking.' });
        }
        if (
          (req.user!.role === 'DOCTOR' || req.user!.role === 'HOSPITAL') &&
          req.user!.hospitalName &&
          booking.hospital !== req.user!.hospitalName
        ) {
          return res.status(403).json({ message: 'Forbidden: Booking belongs to another facility.' });
        }
        if (['CANCELLED', 'COMPLETED'].includes(booking.status)) {
          return res.status(400).json({ message: 'Cannot reschedule a cancelled or completed booking.' });
        }

        if (dateISO) {
          const slotCount = await Booking.countDocuments({
            hospital: booking.hospital,
            dateISO,
            time,
            ...(booking.doctorName ? { doctorName: booking.doctorName } : {}),
            status: { $ne: 'CANCELLED' },
            token: { $ne: token },
          });
          if (slotCount >= MAX_SLOT_CAPACITY) {
            return res.status(409).json({ message: 'Selected time slot is full. Please choose another slot.' });
          }
        }

        const updatePayload: Record<string, any> = {
          date,
          time,
          status: 'PENDING',
          rescheduledAt: new Date().toISOString(),
        };
        if (typeof dateISO === 'string' && dateISO.trim()) updatePayload.dateISO = dateISO.trim();

        const updated = await Booking.findOneAndUpdate(
          { token },
          { $set: updatePayload },
          { new: true, runValidators: true }
        );

        sendNotificationSMS(
          booking.phone,
          `Ad Astra OPD: Token ${token} rescheduled to ${date} (${time}) at ${booking.hospital}.`
        );
        broadcastQueueUpdate(booking.hospital, { type: 'RESCHEDULED', token });
        res.json(serializeBooking(updated));
      } catch (err) {
        console.error('Reschedule booking error:', err);
        res.status(500).json({ message: 'Failed to reschedule booking.' });
      }
    });

    app.post('/api/bookings', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { hospital, date, dateISO, time, patientName, relationship, doctorName, yourName, phone, triageSummary } =
        req.body;

      if (!hospital || !date || !time || !patientName || !phone) {
        return res.status(400).json({ message: 'Missing required booking fields.' });
      }

      const cleanHospital = String(hospital).trim();
      const cleanDateISO = typeof dateISO === 'string' ? dateISO.trim() : undefined;
      const cleanTime = String(time).trim();
      const cleanDoctor = typeof doctorName === 'string' && doctorName.trim() ? doctorName.trim() : undefined;

      try {
        // Slot capacity + duplicate booking guard
        if (cleanDateISO) {
          const duplicate = await Booking.findOne({
            userPhone: req.user!.phone,
            hospital: cleanHospital,
            dateISO: cleanDateISO,
            time: cleanTime,
            status: { $ne: 'CANCELLED' },
          });
          if (duplicate) {
            return res.status(409).json({
              message: `You already hold Token ${duplicate.token} for this time slot.`,
            });
          }

          const slotCount = await Booking.countDocuments({
            hospital: cleanHospital,
            dateISO: cleanDateISO,
            time: cleanTime,
            ...(cleanDoctor ? { doctorName: cleanDoctor } : {}),
            status: { $ne: 'CANCELLED' },
          });
          if (slotCount >= MAX_SLOT_CAPACITY) {
            return res.status(409).json({
              message: 'This OPD slot has reached full capacity. Please select another time slot.',
            });
          }
        }

        // Snapshot patient's medical profile for clinician workbench
        let patientSnapshot: any = undefined;
        if (!req.user!.isGuest) {
          const patientUser = await User.findOne({ phone: req.user!.phone }).select('medicalProfile').lean();
          if (patientUser?.medicalProfile) {
            patientSnapshot = patientUser.medicalProfile;
          }
        }

        const sanitizedBooking = {
          hospital: cleanHospital,
          date: String(date).trim(),
          dateISO: cleanDateISO,
          time: cleanTime,
          patientName: String(patientName).trim(),
          relationship: typeof relationship === 'string' ? relationship.trim() : undefined,
          doctorName: cleanDoctor,
          yourName: String(yourName || patientName).trim(),
          phone: String(phone).trim(),
          triageSummary:
            typeof triageSummary === 'string' && triageSummary.trim()
              ? encryptClinicalText(triageSummary.trim().slice(0, 2000))
              : undefined,
          patientSnapshot,
          userPhone: req.user!.phone,
          status: 'PENDING' as const,
        };

        let booking;
        try {
          booking = await new Booking({
            ...sanitizedBooking,
            token: generateBookingToken(),
          }).save();
        } catch (err: any) {
          if (err?.code === 11000) {
            booking = await new Booking({
              ...sanitizedBooking,
              token: generateBookingToken(),
            }).save();
          } else {
            throw err;
          }
        }

        sendNotificationSMS(
          sanitizedBooking.phone,
          `Ad Astra OPD Confirmed: Token ${booking.token} at ${cleanHospital} on ${sanitizedBooking.date}, ${cleanTime}.`
        );
        broadcastQueueUpdate(cleanHospital, { type: 'CREATED', token: booking.token });

        res.status(201).json(serializeBooking(booking));
      } catch (err) {
        console.error('Create booking error:', err);
        res.status(500).json({ message: 'Failed to create booking.' });
      }
    });

    app.delete('/api/bookings/:token', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { token } = req.params;
      try {
        const booking = await Booking.findOne({ token });
        if (!booking) return res.status(404).json({ message: 'Booking not found.' });
        if (req.user!.role === 'PATIENT' && booking.userPhone !== req.user!.phone) {
          return res.status(403).json({ message: 'You are not authorised to cancel this booking.' });
        }
        if (
          (req.user!.role === 'DOCTOR' || req.user!.role === 'HOSPITAL') &&
          req.user!.hospitalName &&
          booking.hospital !== req.user!.hospitalName
        ) {
          return res.status(403).json({ message: 'Forbidden: Booking belongs to another facility.' });
        }
        booking.status = 'CANCELLED';
        await booking.save();

        sendNotificationSMS(
          booking.phone,
          `Ad Astra OPD: Appointment Token ${token} at ${booking.hospital} has been cancelled.`
        );
        broadcastQueueUpdate(booking.hospital, { type: 'CANCELLED', token });
        res.json({ message: 'Booking cancelled successfully.', booking: serializeBooking(booking) });
      } catch (err) {
        console.error('Cancel booking error:', err);
        res.status(500).json({ message: 'Failed to cancel booking.' });
      }
    });

    // --- HOSPITAL ADMIN ROUTES ---
    app.get(
      '/api/hospital/doctors',
      authMiddleware,
      requireRoles('DOCTOR', 'HOSPITAL'),
      async (req: AuthenticatedRequest, res: Response) => {
        try {
          const { hospitalName } = req.user!;
          const doctors = await User.find({ hospitalName, role: 'DOCTOR' }).select(
            'name phone email specialty lastLogin lastLogout isOnline'
          );
          res.json(doctors);
        } catch (err) {
          console.error('Get doctors error:', err);
          res.status(500).json({ message: 'Failed to fetch doctor list.' });
        }
      }
    );

    app.post(
      '/api/hospital/doctors',
      authMiddleware,
      requireRoles('HOSPITAL'),
      async (req: AuthenticatedRequest, res: Response) => {
        const { name, phone, email, specialty, password } = req.body;
        const hospitalName = req.user!.hospitalName;

        if (!hospitalName) {
          return res.status(400).json({ message: 'Admin account has no assigned hospital.' });
        }
        if (!name?.trim() || !/^\d{10}$/.test(String(phone || '').trim()) || !email?.trim() || !specialty?.trim()) {
          return res.status(400).json({ message: 'Name, 10-digit phone, email, and specialty are required.' });
        }

        const cleanName = String(name).trim().startsWith('Dr.') ? String(name).trim() : `Dr. ${String(name).trim()}`;
        const cleanPhone = String(phone).trim();
        const cleanEmail = String(email).trim().toLowerCase();
        const cleanSpecialty = String(specialty).trim();

        try {
          const exists = await User.findOne({ $or: [{ phone: cleanPhone }, { email: cleanEmail }] });
          if (exists) {
            return res.status(409).json({ message: 'A user with this phone or email already exists.' });
          }
          const passwordHash = await bcrypt.hash(String(password || 'doc123'), 10);
          const created = await new User({
            name: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            specialty: cleanSpecialty,
            hospitalName,
            role: 'DOCTOR',
            passwordHash,
            isOnline: false,
          }).save();

          await Hospital.updateOne(
            { name: hospitalName },
            { $addToSet: { doctors: { name: cleanName, specialty: cleanSpecialty } } }
          );

          await recordAudit(req.user!, 'ADD_DOCTOR', 'DOCTOR', cleanPhone, `Added ${cleanName} (${cleanSpecialty})`);

          res.status(201).json({
            _id: created._id,
            name: created.name,
            phone: created.phone,
            email: created.email,
            specialty: created.specialty,
            isOnline: created.isOnline,
          });
        } catch (err) {
          console.error('Add doctor error:', err);
          res.status(500).json({ message: 'Failed to add clinician.' });
        }
      }
    );

    app.delete(
      '/api/hospital/doctors/:phone',
      authMiddleware,
      requireRoles('HOSPITAL'),
      async (req: AuthenticatedRequest, res: Response) => {
        const hospitalName = req.user!.hospitalName;
        try {
          const doc = await User.findOneAndDelete({
            phone: req.params.phone,
            hospitalName,
            role: 'DOCTOR',
          });
          if (!doc) return res.status(404).json({ message: 'Clinician not found in your facility.' });

          await Hospital.updateOne(
            { name: hospitalName },
            { $pull: { doctors: { name: doc.name } } }
          );
          await recordAudit(req.user!, 'REMOVE_DOCTOR', 'DOCTOR', doc.phone, `Removed ${doc.name}`);
          res.json({ message: 'Clinician removed.' });
        } catch (err) {
          console.error('Remove doctor error:', err);
          res.status(500).json({ message: 'Failed to remove clinician.' });
        }
      }
    );

    app.patch(
      '/api/hospital/bookings/:token/reassign',
      authMiddleware,
      requireRoles('HOSPITAL'),
      async (req: AuthenticatedRequest, res: Response) => {
        const { doctorName } = req.body;
        if (!doctorName || typeof doctorName !== 'string') {
          return res.status(400).json({ message: 'Target doctorName is required.' });
        }
        try {
          const booking = await Booking.findOne({
            token: req.params.token,
            hospital: req.user!.hospitalName,
          });
          if (!booking) return res.status(404).json({ message: 'Booking not found in your facility.' });

          booking.doctorName = doctorName.trim();
          await booking.save();

          await recordAudit(
            req.user!,
            'REASSIGN_BOOKING',
            'BOOKING',
            booking.token,
            `Reassigned to ${booking.doctorName}`
          );
          broadcastQueueUpdate(booking.hospital, {
            type: 'REASSIGNED',
            token: booking.token,
            doctorName: booking.doctorName,
          });
          res.json(serializeBooking(booking));
        } catch (err) {
          console.error('Reassign booking error:', err);
          res.status(500).json({ message: 'Failed to reassign appointment.' });
        }
      }
    );

    app.get(
      '/api/hospital/audit-logs',
      authMiddleware,
      requireRoles('HOSPITAL'),
      async (req: AuthenticatedRequest, res: Response) => {
        try {
          const logs = await AuditLog.find({ hospitalName: req.user!.hospitalName })
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();
          res.json(logs);
        } catch (err) {
          console.error('Audit logs fetch error:', err);
          res.status(500).json({ message: 'Failed to load audit logs.' });
        }
      }
    );

    app.get('/api/feedback', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { role, phone, hospitalName } = req.user!;
        let filter: Record<string, any> = {};
        if (role === 'PATIENT') {
          filter = { userPhone: phone };
        } else if ((role === 'DOCTOR' || role === 'HOSPITAL') && hospitalName) {
          const hospitalBookings = await Booking.find({ hospital: hospitalName })
            .select('userPhone')
            .lean();
          const hospitalPatientPhones = Array.from(
            new Set(hospitalBookings.map((b: any) => b.userPhone).filter(Boolean))
          );
          filter = {
            $or: [{ hospitalName }, { userPhone: { $in: hospitalPatientPhones } }],
          };
        }

        const feedbacks = await Feedback.find(filter).sort({ createdAt: -1 }).lean();
        const masked = feedbacks.map((f: any) => ({
          ...f,
          userPhone: role === 'PATIENT' ? f.userPhone : `****${String(f.userPhone || '').slice(-4)}`,
        }));
        res.json(masked);
      } catch (err) {
        console.error('Get feedback error:', err);
        res.status(500).json({ message: 'Failed to fetch feedback.' });
      }
    });

    app.post('/api/feedback', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
      const { feedback, hospitalName } = req.body;
      if (!feedback || typeof feedback !== 'string' || !feedback.trim()) {
        return res.status(400).json({ message: 'Feedback text cannot be empty.' });
      }
      try {
        let resolvedHospital = typeof hospitalName === 'string' ? hospitalName.trim() : undefined;
        if (!resolvedHospital) {
          const latestBooking = await Booking.findOne({ userPhone: req.user!.phone }).sort({ _id: -1 });
          resolvedHospital = latestBooking?.hospital;
        }
        await new Feedback({
          userPhone: req.user!.phone,
          hospitalName: resolvedHospital,
          feedback: feedback.trim(),
        }).save();
        res.status(201).json({ message: 'ok' });
      } catch (err) {
        console.error('Submit feedback error:', err);
        res.status(500).json({ message: 'Failed to submit feedback.' });
      }
    });

    app.get('/api/hospitals', authMiddleware, async (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(await Hospital.find().sort({ name: 1 }));
      } catch (err) {
        console.error('Get hospitals error:', err);
        res.status(500).json({ message: 'Failed to fetch hospitals.' });
      }
    });

    // --- GLOBAL JSON ERROR HANDLER ---
    app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
      if (err.message?.startsWith('CORS policy')) {
        return res.status(403).json({ message: err.message });
      }
      console.error('Unhandled server error:', err);
      return res.status(500).json({ message: 'Internal server error.' });
    });

    const PORT = process.env.PORT || 3005;
    app.listen(PORT, () => console.log(`Ad Astra Clinical Server LIVE on port ${PORT}`));
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

startServer();
