const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');
const { COMMON_MEDICATIONS } = require('../data/medications');
const { generatePrescriptionPdf } = require('../services/prescriptionPdfService');

// ─── GET /api/prescriptions/medicines/search ──────────────────
// Autocomplete search for medicines, strengths, frequencies, and instructions
const searchMedicines = async (req, res) => {
  try {
    const q = (req.query.q || req.query.query || '').trim().toLowerCase();
    
    if (!q) {
      // Return top 10 recommended default medications
      return res.json({ medicines: COMMON_MEDICATIONS.slice(0, 10) });
    }

    const matches = COMMON_MEDICATIONS.filter((m) =>
      m.name.toLowerCase().includes(q) ||
      (m.brand && m.brand.toLowerCase().includes(q)) ||
      (m.category && m.category.toLowerCase().includes(q))
    ).slice(0, 12);

    return res.json({ medicines: matches });
  } catch (error) {
    console.error('Error searching medicines:', error);
    return res.status(500).json({ message: 'Failed to search medications' });
  }
};

// ─── POST /api/prescriptions ──────────────────────────────────
// Create or save prescription with items and clinical metadata
const createPrescription = async (req, res) => {
  try {
    const {
      appointmentId,
      patientId,
      patientName,
      patientAge,
      patientGender,
      patientPhone,
      hospitalId: bodyHospitalId,
      hospital: bodyHospital,
      department,
      diagnosis,
      symptoms,
      notes,
      vitals,
      items,
      status
    } = req.body;

    // Basic validation
    if (!patientName || !patientName.trim()) {
      return res.status(400).json({ message: 'Patient Name is required' });
    }

    const doctorId = req.user?.id || req.user?._id || null;
    const doctorName = req.user?.name || req.user?.hospital || 'Attending Physician';
    const hospitalId = bodyHospitalId || req.user?.hospitalId || null;
    const hospital = bodyHospital || req.user?.hospital || 'Hospital Health Center';
    const prescriptionStatus = status === 'Finalized' ? 'Finalized' : 'Draft';
    const prescriptionId = 'rx_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

    const prescriptionRecord = {
      id: prescriptionId,
      appointmentId: appointmentId || null,
      doctorId,
      doctorName,
      patientId: patientId || null,
      patientName: patientName.trim(),
      patientAge: patientAge ? String(patientAge) : null,
      patientGender: patientGender || 'Male',
      patientPhone: patientPhone ? String(patientPhone) : null,
      hospitalId: hospitalId ? String(hospitalId) : null,
      hospital,
      department: department || 'General Medicine',
      diagnosis: diagnosis || '',
      symptoms: symptoms || '',
      notes: notes || '',
      vitals: vitals || {},
      status: prescriptionStatus,
      pdfUrl: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Prepare line-item medications
    const medicineItems = Array.isArray(items) ? items.map((m, idx) => ({
      id: `item_${prescriptionId}_${idx + 1}`,
      prescriptionId,
      medicineName: m.medicineName || m.name || '',
      dosage: m.dosage || '',
      frequency: m.frequency || '1-0-1',
      timing: m.timing || 'After Food',
      duration: m.duration || '',
      instructions: m.instructions || '',
      createdAt: new Date().toISOString()
    })).filter(m => Boolean(m.medicineName.trim())) : [];

    let savedInSupabase = false;

    // 1. Try Supabase
    if (supabase) {
      try {
        const { error: rxError } = await supabase
          .from('prescriptions')
          .insert([prescriptionRecord]);

        if (!rxError) {
          savedInSupabase = true;
          if (medicineItems.length > 0) {
            await supabase.from('prescription_items').insert(medicineItems);
          }
        } else {
          console.warn('[Prescription] Supabase insert error, falling back to local DB:', rxError.message);
        }
      } catch (err) {
        console.warn('[Prescription] Supabase exception, fallback to local DB:', err.message);
      }
    }

    // 2. Local DB persistence (always sync or fallback)
    try {
      const db = readDB();
      if (!db.prescriptions) db.prescriptions = [];
      if (!db.prescription_items) db.prescription_items = [];

      db.prescriptions.unshift(prescriptionRecord);
      if (medicineItems.length > 0) {
        db.prescription_items.push(...medicineItems);
      }
      writeDB(db);
    } catch (err) {
      console.error('[Prescription] Local DB write error:', err.message);
    }

    return res.status(201).json({
      message: 'Prescription created successfully',
      prescription: {
        ...prescriptionRecord,
        items: medicineItems
      }
    });
  } catch (error) {
    console.error('Error creating prescription:', error);
    return res.status(500).json({ message: 'Internal server error creating prescription', error: error.message });
  }
};

// ─── GET /api/prescriptions ───────────────────────────────────
// List prescriptions based on role (Admin sees their hospital, Superadmin sees all, User sees own)
const getPrescriptions = async (req, res) => {
  try {
    const { role, id: userId, hospitalId } = req.user || {};
    const { patientId, appointmentId, status, search } = req.query;

    let prescriptions = [];

    if (supabase) {
      try {
        let query = supabase.from('prescriptions').select('*').order('createdAt', { ascending: false });

        if (role === 'admin' && hospitalId) {
          query = query.eq('hospitalId', String(hospitalId));
        } else if (role === 'user' && userId) {
          query = query.eq('patientId', String(userId));
        }

        if (patientId) query = query.eq('patientId', String(patientId));
        if (appointmentId) query = query.eq('appointmentId', String(appointmentId));
        if (status && status !== 'ALL') query = query.eq('status', status);

        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          prescriptions = data;
        }
      } catch (e) {
        // Fallback
      }
    }

    // Fallback or local DB sync
    if (prescriptions.length === 0) {
      const db = readDB();
      let list = db.prescriptions || [];

      if (role === 'admin' && hospitalId) {
        list = list.filter(p => String(p.hospitalId) === String(hospitalId));
      } else if (role === 'user' && userId) {
        list = list.filter(p => String(p.patientId) === String(userId));
      }

      if (patientId) list = list.filter(p => String(p.patientId) === String(patientId));
      if (appointmentId) list = list.filter(p => String(p.appointmentId) === String(appointmentId));
      if (status && status !== 'ALL') list = list.filter(p => p.status === status);

      prescriptions = list;
    }

    // Filter by search query if present
    if (search && search.trim()) {
      const q = search.toLowerCase();
      prescriptions = prescriptions.filter(p =>
        (p.patientName && p.patientName.toLowerCase().includes(q)) ||
        (p.doctorName && p.doctorName.toLowerCase().includes(q)) ||
        (p.id && p.id.toLowerCase().includes(q)) ||
        (p.diagnosis && p.diagnosis.toLowerCase().includes(q))
      );
    }

    return res.json({ prescriptions });
  } catch (error) {
    console.error('Error fetching prescriptions:', error);
    return res.status(500).json({ message: 'Failed to retrieve prescriptions' });
  }
};

// ─── GET /api/prescriptions/patient/:patientId ────────────────
// Return all historical prescriptions for a given patient with JWT authorization checks
const getPrescriptionsByPatient = async (req, res) => {
  try {
    const { patientId } = req.params;
    const { role, id: userId, hospitalId } = req.user || {};

    if (!patientId) {
      return res.status(400).json({ message: 'patientId parameter is required' });
    }

    // JWT user authorization check: patients can only access their own prescriptions
    if (role === 'user' && String(userId) !== String(patientId)) {
      return res.status(403).json({ message: 'Forbidden: you can only view your own prescriptions' });
    }

    let prescriptions = [];

    if (supabase) {
      try {
        let query = supabase
          .from('prescriptions')
          .select('*')
          .eq('patientId', String(patientId))
          .order('createdAt', { ascending: false });

        if (role === 'admin' && hospitalId) {
          query = query.eq('hospitalId', String(hospitalId));
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          prescriptions = data;
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    if (prescriptions.length === 0) {
      const db = readDB();
      let list = (db.prescriptions || []).filter(
        (p) => String(p.patientId) === String(patientId)
      );

      if (role === 'admin' && hospitalId) {
        list = list.filter((p) => String(p.hospitalId) === String(hospitalId));
      }

      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      const allItems = db.prescription_items || [];
      prescriptions = list.map((p) => ({
        ...p,
        items: allItems.filter((item) => String(item.prescriptionId) === String(p.id))
      }));
    }

    return res.json({ prescriptions });
  } catch (error) {
    console.error('Error fetching patient prescriptions:', error);
    return res.status(500).json({ message: 'Failed to retrieve patient prescriptions' });
  }
};

// ─── GET /api/prescriptions/:id ───────────────────────────────
const getPrescriptionById = async (req, res) => {
  try {
    const { id } = req.params;
    let prescription = null;
    let items = [];

    if (supabase) {
      try {
        const { data: rx } = await supabase.from('prescriptions').select('*').eq('id', id).maybeSingle();
        if (rx) {
          prescription = rx;
          const { data: rxItems } = await supabase.from('prescription_items').select('*').eq('prescriptionId', id);
          items = rxItems || [];
        }
      } catch (e) {
        // Fallback to local DB
      }
    }

    if (!prescription) {
      const db = readDB();
      prescription = (db.prescriptions || []).find(p => p.id === id);
      if (prescription) {
        items = (db.prescription_items || []).filter(item => item.prescriptionId === id);
      }
    }

    if (!prescription) {
      return res.status(404).json({ message: 'Prescription not found' });
    }

    return res.json({
      prescription: {
        ...prescription,
        items
      }
    });
  } catch (error) {
    console.error('Error fetching prescription details:', error);
    return res.status(500).json({ message: 'Failed to retrieve prescription details' });
  }
};

// ─── POST /api/prescriptions/preview-pdf ──────────────────────
// Generate real-time PDF buffer for in-app preview before doctor finalizes
const previewPrescriptionPdf = async (req, res) => {
  try {
    const rxData = {
      ...req.body,
      doctorName: req.body.doctorName || req.user?.name || req.user?.hospital || 'Dr. Attending Physician',
      hospital: req.body.hospital || req.user?.hospital || 'Medpark Health Center',
      department: req.body.department || 'General Medicine',
      createdAt: new Date().toISOString()
    };

    const pdfBuffer = await generatePrescriptionPdf(rxData);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Prescription-Preview.pdf"');
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.end(pdfBuffer);
  } catch (error) {
    console.error('Error generating prescription PDF preview:', error);
    return res.status(500).json({ message: 'Failed to generate prescription PDF preview' });
  }
};

// ─── GET /api/prescriptions/:id/pdf ───────────────────────────
// View / Download existing prescription PDF by ID
const getPrescriptionPdf = async (req, res) => {
  try {
    const { id } = req.params;
    let prescription = null;
    let items = [];

    if (supabase) {
      try {
        const { data: rx } = await supabase.from('prescriptions').select('*').eq('id', id).maybeSingle();
        if (rx) {
          prescription = rx;
          const { data: rxItems } = await supabase.from('prescription_items').select('*').eq('prescriptionId', id);
          items = rxItems || [];
        }
      } catch (e) {}
    }

    if (!prescription) {
      const db = readDB();
      prescription = (db.prescriptions || []).find((p) => p.id === id);
      if (prescription) {
        items = (db.prescription_items || []).filter((item) => item.prescriptionId === id);
      }
    }

    if (!prescription) {
      return res.status(404).json({ message: 'Prescription not found' });
    }

    const pdfBuffer = await generatePrescriptionPdf({ ...prescription, items });

    const isDownload = req.path.endsWith('/download') || req.query.download === 'true';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="Prescription-${id}.pdf"`
    );
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.end(pdfBuffer);
  } catch (error) {
    console.error('Error streaming prescription PDF:', error);
    return res.status(500).json({ message: 'Failed to stream prescription PDF' });
  }
};

module.exports = {
  createPrescription,
  getPrescriptions,
  getPrescriptionsByPatient,
  getPrescriptionById,
  searchMedicines,
  previewPrescriptionPdf,
  getPrescriptionPdf
};
