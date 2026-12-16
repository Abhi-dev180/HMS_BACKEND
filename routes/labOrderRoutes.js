const express = require('express');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');
const {
  createLabOrder,
  getAdminLabOrders,
  getMyLabOrders,
  updateLabOrderStatus,
  submitLabOrderResults
} = require('../controllers/labOrderController');

const router = express.Router();

router.post('/', createLabOrder);
router.get('/admin', authMiddleware, roleMiddleware(['admin', 'superadmin']), getAdminLabOrders);
router.get('/my-orders', authMiddleware, getMyLabOrders);
router.patch('/:id/status', authMiddleware, roleMiddleware(['admin', 'superadmin']), updateLabOrderStatus);
router.post('/:id/results', authMiddleware, roleMiddleware(['admin', 'superadmin']), submitLabOrderResults);

module.exports = router;
