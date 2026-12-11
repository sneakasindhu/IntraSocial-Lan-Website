const { Router } = require('express');
const controller = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.get('/overview', authenticate, controller.overview);

module.exports = router;
