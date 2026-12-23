-- Module 3: Live OPD Queue and Token Display Schema (Day 21)
-- Tables: opd_counters, queue_tokens, queue_audit_logs
-- Safe to re-run (CREATE TABLE IF NOT EXISTS)

-- 1. OPD Counters & Consultation Desks
CREATE TABLE IF NOT EXISTS public.opd_counters (
  id                    TEXT PRIMARY KEY,
  "hospitalId"          TEXT NOT NULL,
  department            TEXT NOT NULL DEFAULT 'General',
  "counterName"         TEXT NOT NULL,
  "doctorId"            TEXT,
  "doctorName"          TEXT,
  "roomNumber"          TEXT,
  prefix                TEXT DEFAULT 'OPD',
  "currentTokenNumber"  TEXT,
  "isActive"            BOOLEAN DEFAULT TRUE,
  "soundEnabled"        BOOLEAN DEFAULT TRUE,
  "announcementText"    TEXT DEFAULT '',
  "createdAt"           TIMESTAMPTZ DEFAULT NOW(),
  "updatedAt"           TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS opd_counters_hospital_idx ON public.opd_counters ("hospitalId");
CREATE INDEX IF NOT EXISTS opd_counters_dept_idx     ON public.opd_counters (department);

-- 2. OPD Queue Tokens
CREATE TABLE IF NOT EXISTS public.queue_tokens (
  id                      TEXT PRIMARY KEY,
  "hospitalId"            TEXT NOT NULL,
  department              TEXT NOT NULL DEFAULT 'General',
  "appointmentId"         TEXT,
  "counterId"             TEXT REFERENCES public.opd_counters(id) ON DELETE SET NULL,
  "counterName"           TEXT,
  "roomNumber"            TEXT,
  "patientId"             TEXT,
  "patientName"           TEXT NOT NULL,
  "patientPhone"          TEXT,
  "doctorName"            TEXT,
  "tokenNumber"           TEXT NOT NULL,
  "sequenceNumber"        INTEGER NOT NULL,
  "queueDate"             TEXT NOT NULL,
  status                  TEXT NOT NULL DEFAULT 'Waiting', -- Waiting, Called, Serving, On Hold, Completed, Skipped, Cancelled, Archived
  priority                INTEGER DEFAULT 0,               -- 0 = standard, 1 = emergency override
  "isEmergency"           BOOLEAN DEFAULT FALSE,
  "estimatedWaitMinutes"  INTEGER DEFAULT 0,
  "calledAt"              TIMESTAMPTZ,
  "completedAt"           TIMESTAMPTZ,
  "createdAt"             TIMESTAMPTZ DEFAULT NOW(),
  "updatedAt"             TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS queue_tokens_hospital_date_idx ON public.queue_tokens ("hospitalId", "queueDate", status);
CREATE INDEX IF NOT EXISTS queue_tokens_dept_idx          ON public.queue_tokens (department);
CREATE INDEX IF NOT EXISTS queue_tokens_appointment_idx   ON public.queue_tokens ("appointmentId");
CREATE INDEX IF NOT EXISTS queue_tokens_seq_idx           ON public.queue_tokens ("sequenceNumber" ASC);

-- 3. Queue Audit Logs
CREATE TABLE IF NOT EXISTS public.queue_audit_logs (
  id               TEXT PRIMARY KEY,
  "tokenId"        TEXT REFERENCES public.queue_tokens(id) ON DELETE CASCADE,
  "hospitalId"     TEXT NOT NULL,
  department       TEXT,
  "counterId"      TEXT,
  "tokenNumber"    TEXT,
  action           TEXT NOT NULL, -- GENERATED, CALLED, RECALLED, HELD, COMPLETED, EMERGENCY_INSERT, RESET
  "previousStatus" TEXT,
  "newStatus"      TEXT,
  "performedBy"    TEXT,
  notes            TEXT,
  "createdAt"      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS queue_audit_logs_token_idx    ON public.queue_audit_logs ("tokenId");
CREATE INDEX IF NOT EXISTS queue_audit_logs_hospital_idx ON public.queue_audit_logs ("hospitalId", "createdAt" DESC);
