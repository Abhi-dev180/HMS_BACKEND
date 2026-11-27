const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');
const { COMMON_MEDICATIONS } = require('../data/medications');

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

module.exports = {
  createPrescription,
  getPrescriptions,
  getPrescriptionById,
  searchMedicines
};
