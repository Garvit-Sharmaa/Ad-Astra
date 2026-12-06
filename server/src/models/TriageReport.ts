import { Schema, model, Document } from 'mongoose';

export interface IDifferential {
  condition: string;
  likelihood: 'High' | 'Moderate' | 'Low';
}

export interface ILabMarker {
  name: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  status: 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL';
  note?: string;
}

export interface ITriageReport extends Document {
  userPhone: string;
  source: 'skin' | 'symptoms' | 'lab';
  conclusion: 'MILD' | 'SERIOUS';
  likelyCondition: string;
  differentials?: IDifferential[];
  redFlags?: string[];
  explanation: string;
  selfCareTips?: string[];
  doctorSuggestion?: string;
  labMarkers?: ILabMarker[];
  thumbnailDataUrl?: string;
  language?: string;
  createdAt: Date;
}

const triageReportSchema = new Schema<ITriageReport>(
  {
    userPhone: { type: String, required: true, index: true },
    source: { type: String, enum: ['skin', 'symptoms', 'lab'], required: true },
    conclusion: { type: String, enum: ['MILD', 'SERIOUS'], required: true },
    likelyCondition: { type: String, required: true },
    differentials: [
      {
        condition: { type: String, required: true },
        likelihood: { type: String, enum: ['High', 'Moderate', 'Low'], default: 'Moderate' },
        _id: false,
      },
    ],
    redFlags: [{ type: String }],
    explanation: { type: String, required: true },
    selfCareTips: [{ type: String }],
    doctorSuggestion: { type: String },
    labMarkers: [
      {
        name: { type: String, required: true },
        value: { type: String, required: true },
        unit: { type: String },
        referenceRange: { type: String },
        status: { type: String, enum: ['NORMAL', 'HIGH', 'LOW', 'CRITICAL'], default: 'NORMAL' },
        note: { type: String },
        _id: false,
      },
    ],
    thumbnailDataUrl: { type: String },
    language: { type: String, default: 'en' },
  },
  { timestamps: true }
);

const TriageReport = model<ITriageReport>('TriageReport', triageReportSchema);
export default TriageReport;
