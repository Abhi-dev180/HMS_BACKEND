const express = require('express');
const { createLabOrder } = require('../controllers/labOrderController');

const router = express.Router();

router.post('/', createLabOrder);

module.exports = router;
