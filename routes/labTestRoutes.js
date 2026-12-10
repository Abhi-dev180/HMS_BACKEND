const express = require('express');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');
const {
  getLabTests,
  createLabTest,
  updateLabTest,
  deleteLabTest
} = require('../controllers/labTestController');

const router = express.Router();

router.get('/', getLabTests);
router.post('/', authMiddleware, roleMiddleware(['admin', 'superadmin']), createLabTest);
router.put('/:id', authMiddleware, roleMiddleware(['admin', 'superadmin']), updateLabTest);
router.delete('/:id', authMiddleware, roleMiddleware(['admin', 'superadmin']), deleteLabTest);

module.exports = router;
