import { Schema, model, Document } from 'mongoose';

export interface IPrescriptionMed {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface IPrescription {
  diagnosis?: string;
  medications?: IPrescriptionMed[];
  labTests?: string[];
  followUpDate?: string;
  prescribedBy?: string;
  prescribedAt?: string;
}

export interface IPatientSnapshot {
  age?: number;
  sex?: string;
  bloodGroup?: string;
  allergies?: string[];
  chronicConditions?: string[];
  medications?: string[];
  abhaId?: string;
}

export interface IBooking extends Document {
  hospital: string;
  date: string;
  dateISO?: string;
  time: string;
  token: string;
  patientName: string;
  relationship?: string;
  doctorName?: string;
  yourName?: string;
  phone: string;
  userPhone: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  notes?: string;
  triageSummary?: string;
  patientSnapshot?: IPatientSnapshot;
  prescription?: IPrescription;
  rescheduledAt?: string;
  createdAt?: Date;
}

const prescriptionMedSchema = new Schema<IPrescriptionMed>(
  {
    name: { type: String, required: true },
    dosage: { type: String, required: true },
    frequency: { type: String, required: true },
    duration: { type: String, required: true },
    instructions: { type: String },
  },
  { _id: false }
);

const prescriptionSchema = new Schema<IPrescription>(
  {
    diagnosis: { type: String },
    medications: [prescriptionMedSchema],
    labTests: [{ type: String }],
    followUpDate: { type: String },
    prescribedBy: { type: String },
    prescribedAt: { type: String },
  },
  { _id: false }
);

const patientSnapshotSchema = new Schema<IPatientSnapshot>(
  {
    age: { type: Number },
    sex: { type: String },
    bloodGroup: { type: String },
    allergies: [{ type: String }],
    chronicConditions: [{ type: String }],
    medications: [{ type: String }],
    abhaId: { type: String },
  },
  { _id: false }
);

const bookingSchema = new Schema<IBooking>(
  {
    hospital: { type: String, required: true },
    date: { type: String, required: true },
    dateISO: { type: String, index: true },
    time: { type: String, required: true },
    token: { type: String, required: true, unique: true },
    patientName: { type: String, required: true },
    relationship: { type: String },
    doctorName: { type: String },
    yourName: { type: String, required: true },
    phone: { type: String, required: true },
    userPhone: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING',
    },
    notes: { type: String, default: '' },
    triageSummary: { type: String },
    patientSnapshot: { type: patientSnapshotSchema },
    prescription: { type: prescriptionSchema },
    rescheduledAt: { type: String },
  },
  { timestamps: true }
);

const Booking = model<IBooking>('Booking', bookingSchema);
export default Booking;
