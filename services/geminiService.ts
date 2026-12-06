/**
 * @file services/geminiService.ts
 * @description Re-export shim — all AI service logic lives in AIService.ts.
 */
export {
  startSkinAnalysis,
  getSkinAnalysisConclusion,
  handleSymptomChat,
  updateUserProfile,
  logoutSession,
  queueAnalysisRequest,
  processAnalysisQueue,
} from './AIService';
