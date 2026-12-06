import { Schema, model, Document } from 'mongoose';

export interface IAuditLog extends Document {
  actorPhone: string;
  actorName: string;
  actorRole: 'PATIENT' | 'DOCTOR' | 'HOSPITAL';
  action: string;
  resourceType: 'BOOKING' | 'PRESCRIPTION' | 'PROFILE' | 'TRIAGE' | 'DOCTOR' | 'FEEDBACK';
  resourceId: string;
  hospitalName?: string;
  details?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorPhone: { type: String, required: true, index: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ['PATIENT', 'DOCTOR', 'HOSPITAL'], required: true },
    action: { type: String, required: true },
    resourceType: {
      type: String,
      enum: ['BOOKING', 'PRESCRIPTION', 'PROFILE', 'TRIAGE', 'DOCTOR', 'FEEDBACK'],
      required: true,
    },
    resourceId: { type: String, required: true },
    hospitalName: { type: String, index: true },
    details: { type: String },
  },
  { timestamps: true }
);

const AuditLog = model<IAuditLog>('AuditLog', auditLogSchema);
export default AuditLog;
