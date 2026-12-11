const jwt = require('jsonwebtoken');
const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');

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

module.exports = {
  createLabOrder
};
