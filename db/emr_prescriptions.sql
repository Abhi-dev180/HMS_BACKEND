-- Digital EMR and e-Prescriptions Schema
-- Creates tables for prescriptions, prescription_items, and patient_medical_history
-- Safe to re-run (if-not-exists)

-- 1. Prescriptions Table
create table if not exists public.prescriptions (
  id              text primary key,
  "appointmentId" text references public.appointments(id) on delete set null,
  "doctorId"      text references public.users(id) on delete set null,
  "doctorName"    text,
  "patientId"     text references public.users(id) on delete set null,
  "patientName"   text not null,
  "patientAge"    text,
  "patientGender" text,
  "patientPhone"  text,
  "hospitalId"    text references public.hospitals(id) on delete cascade,
  hospital        text,
  department      text,
  diagnosis       text,
  symptoms        text,
  notes           text,
  vitals          jsonb default '{}'::jsonb,
  status          text default 'Draft', -- 'Draft', 'Finalized', 'Cancelled'
  "pdfUrl"        text,
  "createdAt"     timestamptz default now(),
  "updatedAt"     timestamptz default now()
);

create index if not exists prescriptions_patient_idx     on public.prescriptions ("patientId");
create index if not exists prescriptions_doctor_idx      on public.prescriptions ("doctorId");
create index if not exists prescriptions_hospital_idx    on public.prescriptions ("hospitalId");
create index if not exists prescriptions_appointment_idx on public.prescriptions ("appointmentId");
create index if not exists prescriptions_status_idx      on public.prescriptions (status);
create index if not exists prescriptions_created_idx     on public.prescriptions ("createdAt" desc);

-- 2. Prescription Items (Medications) Table
create table if not exists public.prescription_items (
  id               text primary key,
  "prescriptionId" text not null references public.prescriptions(id) on delete cascade,
  "medicineName"   text not null,
  dosage           text,
  frequency        text, -- e.g., '1-0-1', '1-0-0', '1-1-1'
  timing           text, -- e.g., 'Before Food', 'After Food'
  duration         text, -- e.g., '5 days', '2 weeks'
  instructions     text,
  "createdAt"      timestamptz default now()
);

create index if not exists prescription_items_prescription_idx on public.prescription_items ("prescriptionId");

-- 3. Patient Medical History & External Records Table
create table if not exists public.patient_medical_history (
  id              text primary key,
  "patientId"     text not null references public.users(id) on delete cascade,
  "hospitalId"    text references public.hospitals(id) on delete set null,
  "recordType"    text not null, -- 'Prescription', 'Discharge Summary', 'Lab Scan', 'X-Ray', 'Vaccination', 'Other'
  title           text not null,
  description     text,
  "fileUrl"       text not null,
  "fileType"      text,
  "recordDate"    date default current_date,
  "uploadedBy"    text references public.users(id) on delete set null,
  "createdAt"     timestamptz default now(),
  "updatedAt"     timestamptz default now()
);

create index if not exists medical_history_patient_idx on public.patient_medical_history ("patientId");
create index if not exists medical_history_type_idx    on public.patient_medical_history ("recordType");
create index if not exists medical_history_date_idx    on public.patient_medical_history ("recordDate" desc);
