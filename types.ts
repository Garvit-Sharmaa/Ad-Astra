export enum View {
  Language,
  Login,
  Home,
  Skin,
  Symptoms,
  LabReport,
  Result,
  TriageHistory,
  Booking,
  Confirmation,
  History,
  Profile,
  Feedback,
  Dashboard,
}

export type UserRole = 'PATIENT' | 'DOCTOR' | 'HOSPITAL';

export type MedicalProfile = {
  age?: number;
  sex?: 'Male' | 'Female' | 'Other';
  bloodGroup?: string;
  allergies?: string[];
  chronicConditions?: string[];
  medications?: string[];
  abhaId?: string;
};

export type Differential = {
  condition: string;
  likelihood: 'High' | 'Moderate' | 'Low';
};

export type LabMarker = {
  name: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  status: 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL';
  note?: string;
};

export type TriageResultData = {
  reportId?: string;
  conclusion: 'MILD' | 'SERIOUS';
  likelyCondition?: string;
  differentials?: Differential[];
  redFlags?: string[];
  explanation: string;
  selfCareTips?: string[];
  doctorSuggestion?: string;
  labMarkers?: LabMarker[];
  source?: 'skin' | 'symptoms' | 'lab';
  thumbnailDataUrl?: string;
  createdAt?: string;
};

export type SavedTriageReport = TriageResultData & {
  _id: string;
  createdAt: string;
};

export type ChatMessage = {
  sender: 'user' | 'ai';
  text: string;
};

export type ChatResponse = {
  text?: string;
  isEmergency?: boolean;
  suggestions?: string[];
  triageResult?: TriageResultData;
};

export type PrescriptionMed = {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
};

export type Prescription = {
  diagnosis?: string;
  medications?: PrescriptionMed[];
  labTests?: string[];
  followUpDate?: string;
  prescribedBy?: string;
  prescribedAt?: string;
};

export type BookingDetails = {
  id?: string;
  hospital: string;
  date: string;
  dateISO?: string;
  time: string;
  token: string;
  patientName: string;
  relationship?: string;
  doctorName?: string;
  yourName?: string;
  phone?: string;
  status?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  triageSummary?: string;
  patientSnapshot?: MedicalProfile;
  prescription?: Prescription;
  notes?: string;
  createdAt?: string;
};

export type QueueStatus = {
  token: string;
  status: string;
  nowServing: string;
  patientsAhead: number;
  estimatedWaitMinutes: number;
  totalActive: number;
};

export type SlotAvailability = {
  time: string;
  booked: number;
  capacity: number;
  remaining: number;
  available: boolean;
};

export type User = {
  name: string;
  phone: string;
  isGuest?: boolean;
  role: UserRole;
  specialty?: string;
  hospitalName?: string;
  medicalProfile?: MedicalProfile;
};

export type QueuedAnalysisRequest = {
  id: string;
  kind?: 'skin' | 'lab';
  payload: {
    base64ImageData: string;
    mimeType: string;
    language: string;
    mcqAnswers?: Record<string, string>;
    thumbnailDataUrl?: string;
  };
  timestamp: number;
};
