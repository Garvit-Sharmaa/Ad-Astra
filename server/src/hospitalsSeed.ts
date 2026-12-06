import Hospital from './models/Hospital.js';

export const SEED_HOSPITALS = [
  {
    name: 'District General Hospital, Delhi',
    city: 'Delhi',
    lat: 28.6139,
    lon: 77.2090,
    doctors: [
      { name: 'Dr. Priya Sharma', specialty: 'Cardiology' },
      { name: 'Dr. Rohan Mehra', specialty: 'Dermatology' },
      { name: 'Dr. Anjali Gupta', specialty: 'Pediatrics' },
      { name: 'Dr. Vivek Nair', specialty: 'General Medicine' },
    ],
  },
  {
    name: 'Community Health Center, Gurgaon',
    city: 'Gurgaon',
    lat: 28.4595,
    lon: 77.0266,
    doctors: [
      { name: 'Dr. Vikram Singh', specialty: 'General Medicine' },
      { name: 'Dr. Sunita Patel', specialty: 'Dermatology' },
      { name: 'Dr. Nikhil Arora', specialty: 'ENT' },
    ],
  },
  {
    name: 'City Medical College, Mumbai',
    city: 'Mumbai',
    lat: 19.0760,
    lon: 72.8777,
    doctors: [
      { name: 'Dr. Rajesh Iyer', specialty: 'Cardiology' },
      { name: 'Dr. Fatima Khan', specialty: 'Dermatology' },
      { name: 'Dr. Arjun Desai', specialty: 'General Medicine' },
    ],
  },
  {
    name: 'Apollo Hospital, Chennai',
    city: 'Chennai',
    lat: 13.0827,
    lon: 80.2707,
    doctors: [
      { name: 'Dr. Suresh Kumar', specialty: 'Orthopedics' },
      { name: 'Dr. Meena Reddy', specialty: 'General Medicine' },
      { name: 'Dr. Karthik Subramanian', specialty: 'Gastroenterology' },
    ],
  },
  {
    name: 'Manipal Hospital, Bangalore',
    city: 'Bangalore',
    lat: 12.9716,
    lon: 77.5946,
    doctors: [
      { name: 'Dr. Anand Rao', specialty: 'Neurology' },
      { name: 'Dr. Kavita Joshi', specialty: 'Dermatology' },
      { name: 'Dr. Deepa Menon', specialty: 'Pulmonology' },
    ],
  },
  {
    name: 'Fortis Hospital, Kolkata',
    city: 'Kolkata',
    lat: 22.5726,
    lon: 88.3639,
    doctors: [
      { name: 'Dr. Amit Banerjee', specialty: 'General Medicine' },
      { name: 'Dr. Soma Das', specialty: 'Cardiology' },
    ],
  },
  {
    name: 'KIMS Hospitals, Hyderabad',
    city: 'Hyderabad',
    lat: 17.4239,
    lon: 78.4485,
    doctors: [
      { name: 'Dr. Srinivas Rao', specialty: 'General Medicine' },
      { name: 'Dr. Lakshmi Devi', specialty: 'Pediatrics' },
    ],
  },
  {
    name: 'Ruby Hall Clinic, Pune',
    city: 'Pune',
    lat: 18.5309,
    lon: 73.8784,
    doctors: [
      { name: 'Dr. Sameer Verma', specialty: 'Orthopedics' },
      { name: 'Dr. Neha Kulkarni', specialty: 'Dermatology' },
    ],
  },
  {
    name: 'Zydus Hospital, Ahmedabad',
    city: 'Ahmedabad',
    lat: 23.0384,
    lon: 72.5085,
    doctors: [
      { name: 'Dr. Jignesh Shah', specialty: 'Neurology' },
      { name: 'Dr. Anjali Desai', specialty: 'General Medicine' },
    ],
  },
];

export const seedHospitals = async () => {
  for (const hospital of SEED_HOSPITALS) {
    await Hospital.findOneAndUpdate(
      { name: hospital.name },
      { $setOnInsert: hospital },
      { upsert: true }
    );
  }
};
