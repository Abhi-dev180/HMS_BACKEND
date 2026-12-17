const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');

// ─── GET /api/lab-tests ───────────────────────────────────────
const getLabTests = async (req, res) => {
  try {
    const { hospitalId, category, search } = req.query;
    let tests = [];

    if (supabase) {
      try {
        let query = supabase.from('lab_tests').select('*').order('createdAt', { ascending: false });
        if (hospitalId) query = query.eq('hospitalId', String(hospitalId));
        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          tests = data;
        }
      } catch (e) {
        // Fallback to local db.json
      }
    }

    if (tests.length === 0) {
      const db = readDB();
      tests = db.lab_tests || [];
      if (hospitalId) {
        tests = tests.filter((t) => !t.hospitalId || String(t.hospitalId) === String(hospitalId));
      }
    }

    if (category && category !== 'ALL') {
      tests = tests.filter((t) => (t.category || '').toLowerCase() === category.toLowerCase());
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      tests = tests.filter(
        (t) =>
          (t.name && t.name.toLowerCase().includes(q)) ||
          (t.category && t.category.toLowerCase().includes(q)) ||
          (t.sampleType && t.sampleType.toLowerCase().includes(q))
      );
    }

    return res.json({ tests });
  } catch (error) {
    console.error('Error fetching lab tests:', error);
    return res.status(500).json({ message: 'Failed to fetch lab tests' });
  }
};

// ─── POST /api/lab-tests ──────────────────────────────────────
const createLabTest = async (req, res) => {
  try {
    const { hospitalId: userHospitalId } = req.user || {};
    const {
      name,
      category = 'Pathology',
      sampleType = 'Blood',
      turnaroundTime = '24 Hours',
      price = 0,
      refMin = null,
      refMax = null,
      units = '',
      code = ''
    } = req.body || {};

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Test name is required' });
    }

    const newTest = {
      id: `LAB-${Date.now()}`,
      hospitalId: String(req.body.hospitalId || userHospitalId || '1'),
      name: name.trim(),
      category,
      sampleType,
      turnaroundTime,
      price: Number(price) || 0,
      refMin: refMin !== '' && refMin !== null ? Number(refMin) : null,
      refMax: refMax !== '' && refMax !== null ? Number(refMax) : null,
      units,
      code,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (supabase) {
      try {
        await supabase.from('lab_tests').insert([newTest]);
      } catch (e) {
        // Fallback
      }
    }

    const db = readDB();
    if (!Array.isArray(db.lab_tests)) db.lab_tests = [];
    db.lab_tests.unshift(newTest);
    writeDB(db);

    return res.status(201).json({ message: 'Lab test created', test: newTest });
  } catch (error) {
    console.error('Error creating lab test:', error);
    return res.status(500).json({ message: 'Failed to create lab test' });
  }
};

// ─── PUT /api/lab-tests/:id ───────────────────────────────────
const updateLabTest = async (req, res) => {
  try {
    const { id } = req.params;
    const db = readDB();
    const list = db.lab_tests || [];
    const idx = list.findIndex((t) => t.id === id);

    if (idx === -1) {
      return res.status(404).json({ message: 'Lab test not found' });
    }

    const updated = {
      ...list[idx],
      ...req.body,
      id,
      price: req.body.price !== undefined ? Number(req.body.price) || 0 : list[idx].price,
      updatedAt: new Date().toISOString()
    };

    list[idx] = updated;
    db.lab_tests = list;
    writeDB(db);

    if (supabase) {
      try {
        await supabase.from('lab_tests').update(updated).eq('id', id);
      } catch (e) {
        // Ignore
      }
    }

    return res.json({ message: 'Lab test updated', test: updated });
  } catch (error) {
    console.error('Error updating lab test:', error);
    return res.status(500).json({ message: 'Failed to update lab test' });
  }
};

// ─── DELETE /api/lab-tests/:id ────────────────────────────────
const deleteLabTest = async (req, res) => {
  try {
    const { id } = req.params;
    const db = readDB();
    const list = db.lab_tests || [];
    const idx = list.findIndex((t) => t.id === id);

    if (idx === -1) {
      return res.status(404).json({ message: 'Lab test not found' });
    }

    list.splice(idx, 1);
    db.lab_tests = list;
    writeDB(db);

    if (supabase) {
      try {
        await supabase.from('lab_tests').delete().eq('id', id);
      } catch (e) {
        // Ignore
      }
    }

    return res.json({ message: 'Lab test deleted' });
  } catch (error) {
    console.error('Error deleting lab test:', error);
    return res.status(500).json({ message: 'Failed to delete lab test' });
  }
};

module.exports = {
  getLabTests,
  createLabTest,
  updateLabTest,
  deleteLabTest
};
