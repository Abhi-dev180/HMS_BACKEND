const express = require('express');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');
const {
  createPrescription,
  getPrescriptions,
  getPrescriptionsByPatient,
  getPrescriptionById,
  searchMedicines,
  previewPrescriptionPdf,
  getPrescriptionPdf
} = require('../controllers/prescriptionController');

const router = express.Router();

// ─── Prescription Routes ───────────────────────────────────────
// Search / autocomplete medications catalog (Day 3)
router.get('/medicines/search', authMiddleware, searchMedicines);

// Live PDF Preview for in-form review before submitting (Day 4)
router.post('/preview-pdf', authMiddleware, previewPrescriptionPdf);

// Stream or download prescription PDF by ID (Day 4 & Day 6)
router.get('/:id/pdf', authMiddleware, getPrescriptionPdf);
router.get('/:id/download', authMiddleware, getPrescriptionPdf);

// Create prescription - Doctor/Admin and Superadmin
router.post('/', authMiddleware, roleMiddleware(['admin', 'superadmin']), createPrescription);

// Get list of prescriptions (role filtered)
router.get('/', authMiddleware, getPrescriptions);

// Get historical prescriptions for a specific patient (Day 5)
router.get('/patient/:patientId', authMiddleware, getPrescriptionsByPatient);

// Get single prescription details by ID
router.get('/:id', authMiddleware, getPrescriptionById);

module.exports = router;
