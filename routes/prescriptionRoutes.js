const express = require('express');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');
const {
  createPrescription,
  getPrescriptions,
  getPrescriptionById,
  searchMedicines
} = require('../controllers/prescriptionController');

const router = express.Router();

// ─── Prescription Routes ───────────────────────────────────────
// Search / autocomplete medications catalog (Day 3)
router.get('/medicines/search', authMiddleware, searchMedicines);

// Create prescription - Doctor/Admin and Superadmin
router.post('/', authMiddleware, roleMiddleware(['admin', 'superadmin']), createPrescription);

// Get list of prescriptions (role filtered)
router.get('/', authMiddleware, getPrescriptions);

// Get single prescription details by ID
router.get('/:id', authMiddleware, getPrescriptionById);

module.exports = router;
