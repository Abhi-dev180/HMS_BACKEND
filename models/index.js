const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '../data/db.json');

const getDefaultDB = () => ({
  users: [],
  hospitals: [],
  appointments: [],
  contacts: [],
  feedbacks: [],
  calls: [],
  transcriptions: [],
  subscriptions: [],
  services: [],
  prescriptions: [],
  prescription_items: [],
  patient_medical_history: [],
  demos: [],
  demo_feedback: [],
  payments: [],
  registrations: [],
  lab_categories: [],
  lab_tests: [],
  lab_orders: [],
  lab_test_results: [],
  medical_records: [],
  queue_tokens: [],
  opd_counters: [],
  queue_audit_logs: []
});

const readDB = () => {
  try {
    if (!fs.existsSync(dbPath)) {
      return getDefaultDB();
    }

    const data = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(data);

    return {
      ...parsed,
      users: parsed.users || [],
      hospitals: parsed.hospitals || [],
      appointments: parsed.appointments || [],
      contacts: parsed.contacts || [],
      feedbacks: parsed.feedbacks || [],
      calls: parsed.calls || [],
      transcriptions: parsed.transcriptions || [],
      subscriptions: parsed.subscriptions || [],
      services: parsed.services || [],
      prescriptions: parsed.prescriptions || [],
      prescription_items: parsed.prescription_items || [],
      patient_medical_history: parsed.patient_medical_history || [],
      demos: parsed.demos || [],
      demo_feedback: parsed.demo_feedback || [],
      payments: parsed.payments || [],
      registrations: parsed.registrations || [],
      lab_categories: parsed.lab_categories || [],
      lab_tests: parsed.lab_tests || [],
      lab_orders: parsed.lab_orders || [],
      lab_test_results: parsed.lab_test_results || [],
      medical_records: parsed.medical_records || [],
      queue_tokens: parsed.queue_tokens || [],
      opd_counters: parsed.opd_counters || [],
      queue_audit_logs: parsed.queue_audit_logs || []
    };
  } catch (error) {
    console.error('Error reading db:', error);
    return getDefaultDB();
  }
};

const writeDB = (data) => {
  try {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing to db:', error);
  }
};

module.exports = {
  readDB,
  writeDB
};