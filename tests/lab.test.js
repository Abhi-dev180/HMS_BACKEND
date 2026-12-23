const assert = require('assert');
const {
  getLabTests,
  createLabTest,
  updateLabTest,
  deleteLabTest
} = require('../controllers/labTestController');
const {
  createLabOrder,
  getAdminLabOrders,
  getMyLabOrders,
  updateLabOrderStatus,
  submitLabOrderResults,
  getLabOrderResults,
  getLabReportPdf
} = require('../controllers/labOrderController');
const { generateLabReportPdf } = require('../services/labReportPdfService');
const { readDB, writeDB } = require('../models');

const mockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    sentBuffer: null
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  res.setHeader = (k, v) => {
    res.headers[k] = v;
  };
  res.send = (buf) => {
    res.sentBuffer = buf;
    return res;
  };
  return res;
};

async function runTests() {
  const originalDb = JSON.stringify(readDB());

  try {
    const adminUser = { id: 'qa_admin_1', name: 'QA Pathologist', role: 'admin', hospitalId: 'hosp_qa_1' };
    const patientUser = { id: 'qa_patient_1', name: 'QA Patient', email: 'qapatient@example.com', role: 'user' };

    // ─── 1. Lab Catalog CRUD with zero & decimal values ────────
    const createTestRes = mockRes();
    await createLabTest(
      {
        user: adminUser,
        body: {
          name: 'TSH Ultra-Sensitive',
          category: 'Endocrinology',
          sampleType: 'Blood',
          turnaroundTime: '4 Hours',
          price: 0,
          refMin: 0.45,
          refMax: 4.5,
          units: 'mIU/L'
        }
      },
      createTestRes
    );
    assert.strictEqual(createTestRes.statusCode, 201, 'Lab test create should return 201');
    const createdTest = createTestRes.body.test;
    assert.strictEqual(createdTest.price, 0, 'Zero price should be preserved');
    assert.strictEqual(createdTest.refMin, 0.45, 'Decimal refMin should be preserved');

    const listTestsRes = mockRes();
    await getLabTests({ query: { hospitalId: 'hosp_qa_1', search: 'TSH' } }, listTestsRes);
    assert.strictEqual(listTestsRes.statusCode, 200);
    assert.ok(listTestsRes.body.tests.some((t) => t.id === createdTest.id), 'Created lab test should appear in catalog');

    const updateTestRes = mockRes();
    await updateLabTest(
      { params: { id: createdTest.id }, body: { price: 499.5 } },
      updateTestRes
    );
    assert.strictEqual(updateTestRes.statusCode, 200);
    assert.strictEqual(updateTestRes.body.test.price, 499.5, 'Decimal price update should be preserved');

    // ─── 2. Create Lab Order + Duplicate Slot Guard ────────────
    const orderRes = mockRes();
    await createLabOrder(
      {
        user: patientUser,
        body: {
          patientId: patientUser.id,
          patientName: patientUser.name,
          patientEmail: patientUser.email,
          hospitalId: 'hosp_qa_1',
          hospitalName: 'QA Vet Lab',
          collectionType: 'Home Collection',
          homeAddress: '123 QA Street',
          scheduledDate: '2026-12-28',
          scheduledTime: '10:30',
          totalAmount: 499.5
        }
      },
      orderRes
    );
    assert.strictEqual(orderRes.statusCode, 201);
    const orderId = orderRes.body.order.id;

    // Duplicate slot should return 409 Conflict
    const dupOrderRes = mockRes();
    await createLabOrder(
      {
        user: patientUser,
        body: {
          patientId: patientUser.id,
          patientName: patientUser.name,
          hospitalId: 'hosp_qa_1',
          collectionType: 'Hospital Visit',
          scheduledDate: '2026-12-28',
          scheduledTime: '10:30'
        }
      },
      dupOrderRes
    );
    assert.strictEqual(dupOrderRes.statusCode, 409, 'Double-booking the same lab slot must return 409');

    // ─── 3. Status Transition Edge Cases ────────────────────────
    // Invalid status name -> 400
    const badStatusRes = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, body: { status: 'InvalidStage' } }, badStatusRes);
    assert.strictEqual(badStatusRes.statusCode, 400, 'Unknown status name should return 400');

    // Valid forward transitions: Order Placed -> Sample Collected -> In Analysis
    const step1 = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, body: { status: 'Sample Collected' } }, step1);
    assert.strictEqual(step1.statusCode, 200);
    assert.strictEqual(step1.body.order.status, 'Sample Collected');

    const step2 = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, body: { status: 'In Analysis' } }, step2);
    assert.strictEqual(step2.statusCode, 200);

    // Invalid backward transition: In Analysis -> Order Placed -> 400
    const backStep = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, body: { status: 'Order Placed' } }, backStep);
    assert.strictEqual(backStep.statusCode, 400, 'Backward status transition should return 400');

    // ─── 4. Parameter Results Edge Cases ───────────────────────
    // 4a. Reject missing observedValue
    const missingValRes = mockRes();
    await submitLabOrderResults(
      {
        params: { id: orderId },
        user: adminUser,
        body: { results: [{ testName: 'BlankVal', observedValue: '', refMin: 1, refMax: 5 }] }
      },
      missingValRes
    );
    assert.strictEqual(missingValRes.statusCode, 400, 'Empty observedValue should return 400');

    // 4b. Reject inverted range (refMin > refMax)
    const invertedRangeRes = mockRes();
    await submitLabOrderResults(
      {
        params: { id: orderId },
        user: adminUser,
        body: { results: [{ testName: 'Inverted', observedValue: '5', refMin: 10, refMax: 2 }] }
      },
      invertedRangeRes
    );
    assert.strictEqual(invertedRangeRes.statusCode, 400, 'Inverted reference range should return 400');

    // 4c. Decimals, Zero values, Partial/Missing reference ranges, Qualitative strings
    const edgeResultsRes = mockRes();
    await submitLabOrderResults(
      {
        params: { id: orderId },
        user: adminUser,
        body: {
          results: [
            // Exact decimal boundary -> Normal
            { testName: 'TSH Boundary Low', observedValue: '0.45', refMin: 0.45, refMax: 4.5, units: 'mIU/L' },
            // Below decimal refMin -> Abnormal
            { testName: 'TSH Below Min', observedValue: '0.449', refMin: 0.45, refMax: 4.5, units: 'mIU/L' },
            // Numeric zero within [0, 5] -> Normal
            { testName: 'Bilirubin Zero Normal', observedValue: 0, refMin: 0, refMax: 5, units: 'mg/dL' },
            // Numeric zero below decimal refMin 0.1 -> Abnormal
            { testName: 'Calcium Zero Low', observedValue: 0, refMin: 0.1, refMax: 2.5, units: 'mmol/L' },
            // One-sided lower bound only (refMax missing) -> Abnormal when below refMin
            { testName: 'Only Min Set', observedValue: '9.5', refMin: 10, refMax: '', units: 'g/dL' },
            // One-sided upper bound only (refMin missing) -> Normal when <= refMax
            { testName: 'Only Max Set', observedValue: '0', refMin: null, refMax: 1.5, units: 'IU/L' },
            // Missing both refMin & refMax -> Normal (no range constraint)
            { testName: 'No Ref Range', observedValue: '42.75', refMin: null, refMax: null, units: 'U/L' },
            // Qualitative non-numeric string -> Normal
            { testName: 'Urine Culture', observedValue: 'No Growth', refMin: null, refMax: null, units: '' }
          ]
        }
      },
      edgeResultsRes
    );
    assert.strictEqual(edgeResultsRes.statusCode, 201, 'Edge-case parameter submission should return 201');
    const saved = edgeResultsRes.body.results;
    assert.strictEqual(saved.length, 8);
    assert.strictEqual(saved[0].isAbnormal, false, '0.45 within [0.45, 4.5] must be normal');
    assert.strictEqual(saved[1].isAbnormal, true, '0.449 < 0.45 must be abnormal');
    assert.strictEqual(saved[2].observedValue, '0', 'Numeric zero observedValue must persist as "0"');
    assert.strictEqual(saved[2].refMin, 0, 'Numeric zero refMin must persist as 0');
    assert.strictEqual(saved[2].isAbnormal, false, '0 within [0, 5] must be normal');
    assert.strictEqual(saved[3].isAbnormal, true, '0 < 0.1 must be abnormal');
    assert.strictEqual(saved[4].isAbnormal, true, '9.5 < 10 (only refMin) must be abnormal');
    assert.strictEqual(saved[5].isAbnormal, false, '0 <= 1.5 (only refMax) must be normal');
    assert.strictEqual(saved[6].isAbnormal, false, 'Missing reference range must not flag abnormal');
    assert.strictEqual(saved[7].isAbnormal, false, 'Qualitative non-numeric value must not flag abnormal');

    // ─── 5. Finalize to Delivered & Prevent Further Regression ───
    const step3 = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, headers: {}, body: { status: 'Report Ready' } }, step3);
    assert.strictEqual(step3.statusCode, 200);

    const step4 = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, headers: {}, body: { status: 'Delivered' } }, step4);
    assert.strictEqual(step4.statusCode, 200);

    const regressFromDelivered = mockRes();
    await updateLabOrderStatus({ params: { id: orderId }, body: { status: 'Report Ready' } }, regressFromDelivered);
    assert.strictEqual(regressFromDelivered.statusCode, 400, 'Delivered order cannot move back to Report Ready');

    // ─── 6. Enriched Patient Orders & Results Fetch ───────────
    const myOrdersRes = mockRes();
    await getMyLabOrders({ user: patientUser }, myOrdersRes);
    assert.strictEqual(myOrdersRes.statusCode, 200);
    const enriched = myOrdersRes.body.orders.find((o) => String(o.id) === String(orderId));
    assert.ok(enriched, 'Patient should see their lab order');
    assert.strictEqual(enriched.parameterCount, 8);
    assert.strictEqual(enriched.abnormalCount, 3);

    const getRes = mockRes();
    await getLabOrderResults({ params: { id: orderId } }, getRes);
    assert.strictEqual(getRes.statusCode, 200);
    assert.strictEqual(getRes.body.results.length, 8);

    // ─── 7. PDF Generation with Zero, Decimal, and Missing Ranges ──
    const pdfBuf = await generateLabReportPdf(enriched, saved);
    assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.length > 500, 'PDF buffer should be non-empty');
    assert.strictEqual(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-', 'Output should be a valid PDF');

    const pdfCtrlRes = mockRes();
    await getLabReportPdf({ params: { id: orderId } }, pdfCtrlRes);
    assert.strictEqual(pdfCtrlRes.headers['Content-Type'], 'application/pdf');
    assert.ok(Buffer.isBuffer(pdfCtrlRes.sentBuffer), 'Controller should stream PDF buffer');

    // ─── 8. Delete Lab Test Cleanup ────────────────────────────
    const delTestRes = mockRes();
    await deleteLabTest({ params: { id: createdTest.id } }, delTestRes);
    assert.strictEqual(delTestRes.statusCode, 200);

    console.log('ALL DIAGNOSTIC LAB MODULE QA TESTS PASSED (16 ASSERTIONS)');
  } finally {
    writeDB(JSON.parse(originalDb));
  }
}

runTests().catch((err) => {
  console.error('LAB QA TEST FAILED:', err);
  process.exit(1);
});
