import { Schema, model, Document } from 'mongoose';

export interface IMedicalProfile {
  age?: number;
  sex?: 'Male' | 'Female' | 'Other';
  bloodGroup?: string;
  allergies?: string[];
  chronicConditions?: string[];
  medications?: string[];
  abhaId?: string;
}

export interface IUser extends Document {
  name: string;
  phone: string;
  email?: string;
  passwordHash?: string;
  role: 'PATIENT' | 'DOCTOR' | 'HOSPITAL';
  specialty?: string;
  hospitalName?: string;
  medicalProfile?: IMedicalProfile;
  otp?: string;
  otpExpires?: Date;
  lastLogin?: Date;
  lastLogout?: Date;
  isOnline?: boolean;
}

const medicalProfileSchema = new Schema<IMedicalProfile>(
  {
    age: { type: Number, min: 0, max: 130 },
    sex: { type: String, enum: ['Male', 'Female', 'Other'] },
    bloodGroup: { type: String },
    allergies: [{ type: String }],
    chronicConditions: [{ type: String }],
    medications: [{ type: String }],
    abhaId: { type: String },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>({
  name: { type: String, required: true },
  phone: { type: String, required: true, unique: true, index: true },
  email: { type: String, sparse: true, index: true },
  passwordHash: { type: String },
  role: { type: String, enum: ['PATIENT', 'DOCTOR', 'HOSPITAL'], default: 'PATIENT' },
  specialty: { type: String },
  hospitalName: { type: String },
  medicalProfile: { type: medicalProfileSchema, default: {} },
  otp: { type: String },
  otpExpires: { type: Date },
  lastLogin: { type: Date },
  lastLogout: { type: Date },
  isOnline: { type: Boolean, default: false },
});

const User = model<IUser>('User', userSchema);
export default User;
