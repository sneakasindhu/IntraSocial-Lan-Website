const { Router } = require('express');
const { param, validationResult } = require('express-validator');
const controller = require('../controllers/peopleController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0].msg });
  }
  return next();
}

router.get('/', authenticate, controller.directory);
router.get('/pending', authenticate, authorize('admin'), controller.pendingEmployees);
router.patch(
  '/:userId/approve',
  authenticate,
  authorize('admin'),
  param('userId').isInt({ min: 1 }).withMessage('Employee ID is invalid.'),
  validate,
  controller.approveEmployee,
);

module.exports = router;
