const express = require('express');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');
const {
  createLabOrder,
  getAdminLabOrders,
  getMyLabOrders,
  updateLabOrderStatus,
  submitLabOrderResults,
  getLabOrderResults,
  getLabReportPdf,
  uploadScanMiddleware,
  uploadScannedReport
} = require('../controllers/labOrderController');

const router = express.Router();

router.post('/', createLabOrder);
router.get('/admin', authMiddleware, roleMiddleware(['admin', 'superadmin']), getAdminLabOrders);
router.get('/my-orders', authMiddleware, getMyLabOrders);
router.patch('/:id/status', authMiddleware, roleMiddleware(['admin', 'superadmin']), updateLabOrderStatus);
router.post('/:id/results', authMiddleware, roleMiddleware(['admin', 'superadmin']), submitLabOrderResults);
router.post('/:id/upload-scanned-report', authMiddleware, roleMiddleware(['admin', 'superadmin']), uploadScanMiddleware, uploadScannedReport);
router.get('/:id/results', authMiddleware, getLabOrderResults);
router.get('/:id/report-pdf', authMiddleware, getLabReportPdf);

module.exports = router;
