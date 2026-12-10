const assert = require('assert');
const {
  createPrescription,
  getPrescriptions,
  getPrescriptionsByPatient,
  getPrescriptionById,
  updatePrescription,
  finalizePrescription
} = require('../controllers/prescriptionController');
const { readDB, writeDB } = require('../models');

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  return res;
};

async function runTests() {
  const originalDb = JSON.stringify(readDB());
  let createdId = null;

  try {
    // 1. Create Draft Prescription
    const createReq = {
      user: { id: 'doc_test_1', name: 'Dr. Test', role: 'admin', hospitalId: '1' },
      body: {
        patientId: 'pat_test_1',
        patientName: 'Test Patient',
        patientEmail: 'testpatient@example.com',
        diagnosis: 'Seasonal Flu',
        status: 'Draft',
        items: [{ medicineName: 'Paracetamol', dosage: '500mg', frequency: '1-0-1', duration: '3 days' }]
      }
    };
    const createRes = mockRes();
    await createPrescription(createReq, createRes);
    assert.strictEqual(createRes.statusCode, 201, 'Should return 201 on create');
    assert.ok(createRes.body.prescription?.id, 'Should return created prescription ID');
    createdId = createRes.body.prescription.id;

    // 2. Get Prescriptions (Admin)
    const listReq = { user: { id: 'doc_test_1', role: 'admin', hospitalId: '1' }, query: {} };
    const listRes = mockRes();
    await getPrescriptions(listReq, listRes);
    assert.strictEqual(listRes.statusCode, 200);
    assert.ok(listRes.body.prescriptions.some((p) => p.id === createdId), 'Created prescription should appear in list');

    // 3. Patient Authorization Check (403 for another user)
    const unauthReq = {
      user: { id: 'other_user', role: 'user' },
      params: { patientId: 'pat_test_1' }
    };
    const unauthRes = mockRes();
    await getPrescriptionsByPatient(unauthReq, unauthRes);
    assert.strictEqual(unauthRes.statusCode, 403, 'Should block another patient from viewing records');

    // 4. Get Single Prescription by ID
    const byIdReq = { user: { id: 'doc_test_1', role: 'admin' }, params: { id: createdId } };
    const byIdRes = mockRes();
    await getPrescriptionById(byIdReq, byIdRes);
    assert.strictEqual(byIdRes.statusCode, 200);
    assert.strictEqual(byIdRes.body.prescription.diagnosis, 'Seasonal Flu');

    // 5. Update Draft Prescription
    const updateReq = {
      user: { id: 'doc_test_1', role: 'admin' },
      params: { id: createdId },
      body: { diagnosis: 'Viral Fever' }
    };
    const updateRes = mockRes();
    await updatePrescription(updateReq, updateRes);
    assert.strictEqual(updateRes.statusCode, 200);
    assert.strictEqual(updateRes.body.prescription.diagnosis, 'Viral Fever');

    // 6. Finalize Prescription
    const finReq = { user: { id: 'doc_test_1', role: 'admin' }, params: { id: createdId } };
    const finRes = mockRes();
    await finalizePrescription(finReq, finRes);
    assert.strictEqual(finRes.statusCode, 200);
    assert.strictEqual(finRes.body.prescription.status, 'Finalized');

    console.log('ALL PRESCRIPTION CRUD INTEGRATION TESTS PASSED');
  } finally {
    // Restore db.json so test data does not pollute local storage
    writeDB(JSON.parse(originalDb));
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
