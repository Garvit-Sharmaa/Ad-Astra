import {
  TriageResultData,
  ChatResponse,
  QueuedAnalysisRequest,
  User,
  MedicalProfile,
  SavedTriageReport,
  QueueStatus,
  SlotAvailability,
} from '../types';
import { BACKEND_URL } from '../constants';
import {
  addQueuedRequest,
  getQueuedRequests,
  removeQueuedRequest,
  getOfflineResults,
  setOfflineResults,
} from './offlineDb';

async function apiFetch(endpoint: string, options: RequestInit = {}) {
  const token = localStorage.getItem('healthAppToken');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}${endpoint}`, { ...options, headers });
  } catch (networkError) {
    console.error('Network error in apiFetch:', networkError);
    throw new Error('Unable to connect to the server. Please check your internet connection and try again.');
  }

  if (!response.ok) {
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitMsg = retryAfter
        ? `Rate limit reached. Please wait ${retryAfter} seconds before trying again.`
        : 'Too many requests. Please wait a moment and try again.';
      throw new Error(waitMsg);
    }

    let errorMessage = `The server responded with an error (Status: ${response.status}).`;
    try {
      const jsonData = await response.json();
      if (jsonData.message) {
        errorMessage = jsonData.message;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new Error(errorMessage);
  }

  try {
    return await response.json();
  } catch {
    throw new Error('Received an invalid response from the server.');
  }
}

export async function startSkinAnalysis(
  base64ImageData: string,
  mimeType: string
): Promise<{ description: string }> {
  return await apiFetch('/api/ai/describe-skin-image', {
    method: 'POST',
    body: JSON.stringify({ base64ImageData, mimeType }),
  });
}

export async function getSkinAnalysisConclusion(
  visualDescription: string,
  mcqAnswers: Record<string, string>,
  language: string,
  thumbnailDataUrl?: string
): Promise<TriageResultData> {
  return await apiFetch('/api/ai/get-skin-conclusion', {
    method: 'POST',
    body: JSON.stringify({ visualDescription, mcqAnswers, language, thumbnailDataUrl }),
  });
}

export async function analyzeLabReport(
  base64ImageData: string,
  mimeType: string,
  language: string
): Promise<TriageResultData> {
  return await apiFetch('/api/ai/analyze-lab', {
    method: 'POST',
    body: JSON.stringify({ base64ImageData, mimeType, language }),
  });
}

export async function handleSymptomChat(
  message: string,
  language: string,
  chatHistory?: any[]
): Promise<ChatResponse> {
  return await apiFetch('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ message, language, history: chatHistory || [] }),
  });
}

export async function fetchUserProfile(): Promise<{ user: User }> {
  return await apiFetch('/api/profile');
}

export async function updateUserProfile(updatedUser: {
  name: string;
  phone: string;
  medicalProfile?: MedicalProfile;
}): Promise<{ user: User; token?: string }> {
  return await apiFetch('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(updatedUser),
  });
}

export async function fetchTriageReports(): Promise<SavedTriageReport[]> {
  return await apiFetch('/api/triage-reports');
}

export async function deleteTriageReport(id: string): Promise<void> {
  await apiFetch(`/api/triage-reports/${id}`, { method: 'DELETE' });
}

export async function fetchSlotAvailability(
  hospital: string,
  dateISO: string,
  doctorName?: string
): Promise<SlotAvailability[]> {
  const params = new URLSearchParams({ hospital, dateISO });
  if (doctorName) params.set('doctorName', doctorName);
  const res = await apiFetch(`/api/slots?${params.toString()}`);
  return res.slots || [];
}

export async function fetchQueueStatus(token: string): Promise<QueueStatus> {
  return await apiFetch(`/api/bookings/${encodeURIComponent(token)}/queue-status`);
}

export async function logoutSession(): Promise<void> {
  const token = localStorage.getItem('healthAppToken');
  if (!token) return;
  try {
    await fetch(`${BACKEND_URL}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'ngrok-skip-browser-warning': 'true',
      },
    });
  } catch {
    // Best-effort server logout
  }
}

// --- INDEXEDDB OFFLINE QUEUE LOGIC ---

export async function queueAnalysisRequest(
  payload: {
    base64ImageData: string;
    mimeType: string;
    language: string;
    mcqAnswers?: Record<string, string>;
    thumbnailDataUrl?: string;
  },
  kind: 'skin' | 'lab' = 'skin'
): Promise<boolean> {
  const newRequest: QueuedAnalysisRequest = {
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    payload,
    timestamp: Date.now(),
  };
  return await addQueuedRequest(newRequest);
}

export async function processAnalysisQueue(): Promise<void> {
  const queue = await getQueuedRequests();
  if (queue.length === 0) return;

  const results = await getOfflineResults();
  let processedAny = false;

  for (const request of queue) {
    try {
      const endpoint = request.kind === 'lab' ? '/api/ai/analyze-lab' : '/api/ai/analyze-skin';
      const result: TriageResultData = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(request.payload),
      });
      results.push({ ...result, source: request.kind || 'skin' });
      await removeQueuedRequest(request.id);
      processedAny = true;
    } catch (error) {
      console.error(`Failed to process queued request ${request.id}:`, error);
    }
  }

  if (processedAny) {
    await setOfflineResults(results);
    window.dispatchEvent(new CustomEvent('queueProcessed'));
  }
}

export { getOfflineResults, setOfflineResults };
