const jwt = require('jsonwebtoken');
const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');
const { getBookedSlotsForDate } = require('../services/googleCalendarService');
const { generateLabReportPdf } = require('../services/labReportPdfService');

const SECRET = process.env.JWT_SECRET || 'secret123';

const extractOptionalUser = (req) => {
  if (req.user) return req.user;
  const auth = req.headers?.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  try {
    return jwt.verify(auth.slice(7), SECRET);
  } catch {
    return null;
  }
};

// ─── POST /api/lab-orders ─────────────────────────────────────
const createLabOrder = async (req, res) => {
  try {
    const authUser = extractOptionalUser(req);
    const {
      patientId,
      patientName,
      patientEmail,
      patientPhone,
      hospitalId,
      hospitalName,
      collectionType = 'Hospital Visit',
      homeAddress = '',
      scheduledDate,
      scheduledTime,
      totalAmount,
      paymentStatus = 'Pending',
      paymentId = null,
      paymentMethod = null,
      testIds = []
    } = req.body || {};

    if (!patientName || !String(patientName).trim()) {
      return res.status(400).json({ message: 'Patient name is required' });
    }
    if (!hospitalId) {
      return res.status(400).json({ message: 'Hospital selection is required' });
    }

    const normalizedCollection =
      String(collectionType).toLowerCase().includes('home') ? 'Home Collection' : 'Hospital Visit';

    if (normalizedCollection === 'Home Collection' && (!homeAddress || !String(homeAddress).trim())) {
      return res.status(400).json({ message: 'Home address is required for Home Collection' });
    }

    if (scheduledDate && scheduledTime) {
      const booked = await getBookedSlotsForDate(scheduledDate, hospitalId);
      const dbCheck = readDB();
      const labBooked = (dbCheck.lab_orders || []).some(
        (o) => o.scheduledDate === scheduledDate && String(o.hospitalId) === String(hospitalId) && o.scheduledTime === scheduledTime
      );
      if ((booked && booked.includes(scheduledTime)) || labBooked) {
        return res.status(409).json({ message: 'This time slot is already booked. Please choose another slot.' });
      }
    }

    const parsedTests = Array.isArray(testIds) ? testIds : [];
    const now = new Date().toISOString();
    const orderNumber = `LAB-${Math.floor(1000 + Math.random() * 9000)}`;

    const newOrder = {
      id: Date.now().toString(),
      orderNumber,
      patientId: authUser?.id || patientId || null,
      patientName: String(patientName).trim(),
      patientEmail: patientEmail ? String(patientEmail).trim() : (authUser?.email || ''),
      patientPhone: patientPhone ? String(patientPhone).trim() : (authUser?.mobile || ''),
      hospitalId: String(hospitalId),
      hospitalName: hospitalName ? String(hospitalName).trim() : '',
      collectionType: normalizedCollection,
      homeAddress: normalizedCollection === 'Home Collection' ? String(homeAddress).trim() : '',
      scheduledDate: scheduledDate || '',
      scheduledTime: scheduledTime || '',
      totalAmount: Number(totalAmount) || 0,
      paymentStatus: String(paymentStatus || 'Pending'),
      paymentId: paymentId || null,
      paymentMethod: paymentMethod || null,
      status: 'Order Placed',
      testIds: parsedTests,
      createdAt: now,
      updatedAt: now
    };

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('lab_orders')
          .insert({
            id: newOrder.id,
            orderNumber: newOrder.orderNumber,
            patientId: newOrder.patientId,
            patientName: newOrder.patientName,
            patientEmail: newOrder.patientEmail,
            patientPhone: newOrder.patientPhone,
            hospitalId: newOrder.hospitalId,
            hospitalName: newOrder.hospitalName,
            collectionType: newOrder.collectionType,
            homeAddress: newOrder.homeAddress,
            scheduledDate: newOrder.scheduledDate,
            scheduledTime: newOrder.scheduledTime,
            totalAmount: newOrder.totalAmount,
            paymentStatus: newOrder.paymentStatus,
            status: newOrder.status,
            testIds: newOrder.testIds,
            createdAt: newOrder.createdAt,
            updatedAt: newOrder.updatedAt
          })
          .select()
          .single();

        if (!error && data) {
          return res.status(201).json({ message: 'Lab order placed successfully', order: data });
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    const db = readDB();
    db.lab_orders = db.lab_orders || [];
    db.lab_orders.unshift(newOrder);
    writeDB(db);

    return res.status(201).json({ message: 'Lab order placed successfully', order: newOrder });
  } catch (err) {
    console.error('[labOrderController] createLabOrder error:', err);
    return res.status(500).json({ message: 'Failed to place lab order' });
  }
};

// ─── GET /api/lab-orders/admin ───────────────────────────────
const getAdminLabOrders = async (req, res) => {
  try {
    const { hospital_id, hospitalId, status, search } = req.query;
    const effectiveHospitalId = hospital_id || hospitalId || (req.user?.role === 'admin' ? req.user?.hospitalId : null);
    let orders = [];

    if (supabase) {
      try {
        let query = supabase.from('lab_orders').select('*').order('createdAt', { ascending: false });
        if (effectiveHospitalId) query = query.eq('hospitalId', String(effectiveHospitalId));
        if (status && status !== 'ALL') query = query.eq('status', status);
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          orders = data;
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    if (orders.length === 0) {
      const db = readDB();
      orders = db.lab_orders || [];
      if (effectiveHospitalId) {
        orders = orders.filter((o) => String(o.hospitalId) === String(effectiveHospitalId));
      }
      if (status && status !== 'ALL') {
        orders = orders.filter((o) => (o.status || '').toLowerCase() === status.toLowerCase());
      }
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      orders = orders.filter(
        (o) =>
          (o.orderNumber && o.orderNumber.toLowerCase().includes(q)) ||
          (o.patientName && o.patientName.toLowerCase().includes(q)) ||
          (o.patientPhone && o.patientPhone.toLowerCase().includes(q)) ||
          (o.patientEmail && o.patientEmail.toLowerCase().includes(q)) ||
          (o.hospitalName && o.hospitalName.toLowerCase().includes(q))
      );
    }

    return res.json({ orders });
  } catch (err) {
    console.error('[labOrderController] getAdminLabOrders error:', err);
    return res.status(500).json({ message: 'Failed to load lab orders' });
  }
};

// ─── GET /api/lab-orders/my-orders ───────────────────────────
const getMyLabOrders = async (req, res) => {
  try {
    const userId = req.user?.id ? String(req.user.id) : null;
    const userEmail = req.user?.email ? String(req.user.email).toLowerCase() : null;
    let orders = [];

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('lab_orders')
          .select('*')
          .order('createdAt', { ascending: false });
        if (!error && Array.isArray(data)) {
          orders = data.filter(
            (o) =>
              (userId && String(o.patientId) === userId) ||
              (userEmail && (o.patientEmail || '').toLowerCase() === userEmail)
          );
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    if (orders.length === 0) {
      const db = readDB();
      orders = (db.lab_orders || []).filter(
        (o) =>
          (userId && String(o.patientId) === userId) ||
          (userEmail && (o.patientEmail || '').toLowerCase() === userEmail)
      );
    }

    return res.json({ orders });
  } catch (err) {
    console.error('[labOrderController] getMyLabOrders error:', err);
    return res.status(500).json({ message: 'Failed to load your lab orders' });
  }
};

const VALID_STATUSES = [
  'Order Placed',
  'Sample Collected',
  'In Analysis',
  'Report Ready',
  'Delivered'
];

// ─── PATCH /api/lab-orders/:id/status ─────────────────────────
const updateLabOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

    if (!status || !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`
      });
    }

    const now = new Date().toISOString();

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('lab_orders')
          .update({ status, updatedAt: now })
          .eq('id', String(id))
          .select()
          .single();

        if (!error && data) {
          return res.json({ message: 'Lab order status updated', order: data });
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    const db = readDB();
    db.lab_orders = db.lab_orders || [];
    const idx = db.lab_orders.findIndex((o) => String(o.id) === String(id));
    if (idx === -1) {
      return res.status(404).json({ message: 'Lab order not found' });
    }

    db.lab_orders[idx] = {
      ...db.lab_orders[idx],
      status,
      updatedAt: now
    };
    writeDB(db);

    return res.json({ message: 'Lab order status updated', order: db.lab_orders[idx] });
  } catch (err) {
    console.error('[labOrderController] updateLabOrderStatus error:', err);
    return res.status(500).json({ message: 'Failed to update lab order status' });
  }
};

// ─── POST /api/lab-orders/:id/results ────────────────────────
const submitLabOrderResults = async (req, res) => {
  try {
    const { id } = req.params;
    const { results = [], verifiedBy = '' } = req.body || {};

    if (!Array.isArray(results) || results.length === 0) {
      return res.status(400).json({ message: 'Results array is required' });
    }

    const now = new Date().toISOString();
    const verifier = verifiedBy || req.user?.name || req.user?.email || 'Lab Technician';

    const processed = results.map((item, idx) => {
      const numVal = parseFloat(item.observedValue);
      const minVal = item.refMin !== undefined && item.refMin !== null && item.refMin !== '' ? Number(item.refMin) : null;
      const maxVal = item.refMax !== undefined && item.refMax !== null && item.refMax !== '' ? Number(item.refMax) : null;

      let isAbnormal = false;
      if (!Number.isNaN(numVal)) {
        if (minVal !== null && !Number.isNaN(minVal) && numVal < minVal) isAbnormal = true;
        if (maxVal !== null && !Number.isNaN(maxVal) && numVal > maxVal) isAbnormal = true;
      }

      return {
        id: `${Date.now()}_${idx}`,
        orderId: String(id),
        testId: item.testId ? String(item.testId) : null,
        testName: String(item.testName || 'Parameter').trim(),
        observedValue: String(item.observedValue ?? '').trim(),
        refMin: minVal,
        refMax: maxVal,
        units: item.units ? String(item.units).trim() : '',
        isAbnormal,
        technicianNotes: item.technicianNotes ? String(item.technicianNotes).trim() : '',
        verifiedBy: verifier,
        verifiedAt: now,
        createdAt: now
      };
    });

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('lab_test_results')
          .insert(processed)
          .select();
        if (!error && Array.isArray(data)) {
          return res.status(201).json({ message: 'Lab results saved', results: data });
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    const db = readDB();
    db.lab_test_results = db.lab_test_results || [];
    db.lab_test_results.push(...processed);
    writeDB(db);

    return res.status(201).json({ message: 'Lab results saved', results: processed });
  } catch (err) {
    console.error('[labOrderController] submitLabOrderResults error:', err);
    return res.status(500).json({ message: 'Failed to save lab results' });
  }
};

const loadOrderAndResults = async (orderId) => {
  let order = null;
  let results = [];

  if (supabase) {
    try {
      const { data: oData } = await supabase
        .from('lab_orders')
        .select('*')
        .eq('id', String(orderId))
        .single();
      if (oData) order = oData;

      const { data: rData } = await supabase
        .from('lab_test_results')
        .select('*')
        .eq('orderId', String(orderId))
        .order('createdAt', { ascending: true });
      if (Array.isArray(rData)) results = rData;
    } catch (_) {}
  }

  const db = readDB();
  if (!order) {
    order = (db.lab_orders || []).find((o) => String(o.id) === String(orderId)) || null;
  }
  if (results.length === 0) {
    results = (db.lab_test_results || []).filter((r) => String(r.orderId) === String(orderId));
  }

  return { order, results };
};

// ─── GET /api/lab-orders/:id/results ──────────────────────────
const getLabOrderResults = async (req, res) => {
  try {
    const { order, results } = await loadOrderAndResults(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Lab order not found' });
    }
    return res.json({ order, results });
  } catch (err) {
    console.error('[labOrderController] getLabOrderResults error:', err);
    return res.status(500).json({ message: 'Failed to load lab results' });
  }
};

// ─── GET /api/lab-orders/:id/report-pdf ───────────────────────
const getLabReportPdf = async (req, res) => {
  try {
    const { order, results } = await loadOrderAndResults(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Lab order not found' });
    }

    const pdfBuffer = await generateLabReportPdf(order, results);
    const filename = `lab_report_${order.orderNumber || order.id}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[labOrderController] getLabReportPdf error:', err);
    return res.status(500).json({ message: 'Could not generate lab report PDF' });
  }
};

module.exports = {
  createLabOrder,
  getAdminLabOrders,
  getMyLabOrders,
  updateLabOrderStatus,
  submitLabOrderResults,
  getLabOrderResults,
  getLabReportPdf
};
