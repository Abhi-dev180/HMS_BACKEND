-- Module 2: Diagnostic Lab Report System Schema (Day 11)
-- Tables: lab_categories, lab_tests, lab_orders, lab_test_results

CREATE TABLE IF NOT EXISTS lab_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  "hospitalId" TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_tests (
  id TEXT PRIMARY KEY,
  "categoryId" TEXT REFERENCES lab_categories(id) ON DELETE SET NULL,
  "hospitalId" TEXT,
  name TEXT NOT NULL,
  code TEXT,
  "sampleType" TEXT DEFAULT 'Blood',
  "turnaroundTime" TEXT DEFAULT '24 Hours',
  price NUMERIC(10, 2) DEFAULT 0,
  "refMin" NUMERIC(10, 2),
  "refMax" NUMERIC(10, 2),
  units TEXT,
  "isActive" BOOLEAN DEFAULT TRUE,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_orders (
  id TEXT PRIMARY KEY,
  "orderNumber" TEXT UNIQUE,
  "patientId" TEXT,
  "patientName" TEXT NOT NULL,
  "patientEmail" TEXT,
  "patientPhone" TEXT,
  "hospitalId" TEXT NOT NULL,
  "hospitalName" TEXT,
  "collectionType" TEXT DEFAULT 'Hospital Visit',
  "homeAddress" TEXT,
  "scheduledDate" TEXT,
  "scheduledTime" TEXT,
  "totalAmount" NUMERIC(10, 2) DEFAULT 0,
  "paymentStatus" TEXT DEFAULT 'Pending',
  status TEXT DEFAULT 'Pending',
  "testIds" JSONB DEFAULT '[]'::jsonb,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_test_results (
  id TEXT PRIMARY KEY,
  "orderId" TEXT REFERENCES lab_orders(id) ON DELETE CASCADE,
  "testId" TEXT REFERENCES lab_tests(id) ON DELETE SET NULL,
  "testName" TEXT NOT NULL,
  "observedValue" TEXT,
  "refMin" NUMERIC(10, 2),
  "refMax" NUMERIC(10, 2),
  units TEXT,
  "isAbnormal" BOOLEAN DEFAULT FALSE,
  "technicianNotes" TEXT,
  "verifiedBy" TEXT,
  "verifiedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ DEFAULT NOW()
);
