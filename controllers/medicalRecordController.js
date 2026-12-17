const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');

const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PDF, JPG, and PNG files are allowed.'));
    }
  }
});

const uploadBufferToCloudinary = (buffer, originalname, mimetype) => {
  return new Promise((resolve, reject) => {
    const resourceType = mimetype === 'application/pdf' ? 'raw' : 'image';
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'hms/medical-records',
        resource_type: resourceType,
        public_id: `${Date.now()}-${originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

// ─── POST /api/medical-records/upload ─────────────────────────
const uploadMedicalRecord = async (req, res) => {
  try {
    const { id: userId } = req.user || {};
    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const { title, category = 'Other', notes = '' } = req.body || {};
    const { originalname, mimetype, size, buffer } = req.file;

    let fileUrl = '';
    let publicId = null;

    if (
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      try {
        const result = await uploadBufferToCloudinary(buffer, originalname, mimetype);
        fileUrl = result.secure_url;
        publicId = result.public_id;
      } catch (cloudErr) {
        console.warn('[medicalRecords] Cloudinary upload failed, using data URL fallback:', cloudErr.message);
        fileUrl = `data:${mimetype};base64,${buffer.toString('base64')}`;
      }
    } else {
      fileUrl = `data:${mimetype};base64,${buffer.toString('base64')}`;
    }

    const record = {
      id: `MR-${Date.now()}`,
      patientId: String(userId),
      title: (title && title.trim()) || originalname,
      category,
      notes,
      fileName: originalname,
      fileType: mimetype,
      fileSize: size,
      fileUrl,
      publicId,
      uploadedAt: new Date().toISOString()
    };

    if (supabase) {
      try {
        await supabase.from('medical_records').insert([record]);
      } catch (e) {
        // Fallback to local db.json
      }
    }

    const db = readDB();
    if (!Array.isArray(db.medical_records)) {
      db.medical_records = [];
    }
    db.medical_records.unshift(record);
    writeDB(db);

    return res.status(201).json({
      message: 'Medical record uploaded successfully',
      record
    });
  } catch (error) {
    console.error('Error uploading medical record:', error);
    return res.status(500).json({ message: error.message || 'Failed to upload medical record' });
  }
};

// ─── GET /api/medical-records ─────────────────────────────────
const getMedicalRecords = async (req, res) => {
  try {
    const { id: userId, role } = req.user || {};
    const targetPatientId = req.query.patientId || userId;

    if (role === 'user' && String(targetPatientId) !== String(userId)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    let records = [];

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('medical_records')
          .select('*')
          .eq('patientId', String(targetPatientId))
          .order('uploadedAt', { ascending: false });
        if (!error && Array.isArray(data) && data.length > 0) {
          records = data;
        }
      } catch (e) {
        // Fallback
      }
    }

    if (records.length === 0) {
      const db = readDB();
      records = (db.medical_records || [])
        .filter((r) => String(r.patientId) === String(targetPatientId))
        .sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));
    }

    return res.json({ records });
  } catch (error) {
    console.error('Error fetching medical records:', error);
    return res.status(500).json({ message: 'Failed to fetch medical records' });
  }
};

// ─── DELETE /api/medical-records/:id ──────────────────────────
const deleteMedicalRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const { id: userId, role } = req.user || {};

    const db = readDB();
    const list = db.medical_records || [];
    const idx = list.findIndex((r) => r.id === id);

    if (idx === -1) {
      return res.status(404).json({ message: 'Medical record not found' });
    }

    if (role === 'user' && String(list[idx].patientId) !== String(userId)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    list.splice(idx, 1);
    db.medical_records = list;
    writeDB(db);

    if (supabase) {
      try {
        await supabase.from('medical_records').delete().eq('id', id);
      } catch (e) {
        // Ignore
      }
    }

    return res.json({ message: 'Medical record deleted' });
  } catch (error) {
    console.error('Error deleting medical record:', error);
    return res.status(500).json({ message: 'Failed to delete medical record' });
  }
};

module.exports = {
  upload,
  uploadMedicalRecord,
  getMedicalRecords,
  deleteMedicalRecord
};
