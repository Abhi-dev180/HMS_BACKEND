const express = require('express');
const { authMiddleware } = require('../middleware/authMiddleware');
const {
  upload,
  uploadMedicalRecord,
  getMedicalRecords,
  deleteMedicalRecord
} = require('../controllers/medicalRecordController');

const router = express.Router();

// Upload external medical record (PDF/JPG/PNG)
router.post('/upload', authMiddleware, upload.single('file'), uploadMedicalRecord);

// List patient's uploaded medical records
router.get('/', authMiddleware, getMedicalRecords);

// Delete a medical record
router.delete('/:id', authMiddleware, deleteMedicalRecord);

module.exports = router;
