const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const controller = require('../controllers/authController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();
const roles = ['admin', 'hr', 'employee'];
const strongPassword = (value) => /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array().map(({ path, msg }) => ({ field: path, message: msg })) });
  }
  return next();
}

const emailRule = body('email').trim().normalizeEmail().isEmail().withMessage('Enter a valid work email address.').isLength({ max: 254 });
const passwordRule = body('password').isString().isLength({ min: 12, max: 128 }).withMessage('Password must be at least 12 characters.')
  .custom((value) => Buffer.byteLength(value, 'utf8') <= 72).withMessage('Password must be no more than 72 UTF-8 bytes.')
  .custom(strongPassword).withMessage('Use at least one uppercase letter, lowercase letter, and number.');

router.post('/register',
  body('fullName').trim().isLength({ min: 2, max: 100 }).withMessage('Enter your full name.'),
  body('employeeId').trim().isLength({ min: 2, max: 40 }).withMessage('Enter a valid employee ID.'),
  emailRule,
  passwordRule,
  body('departmentId').optional({ nullable: true, checkFalsy: true }).isInt({ min: 1 }).withMessage('Select a valid department.'),
  body('designation').optional({ checkFalsy: true }).trim().isLength({ max: 100 }).withMessage('Designation must be 100 characters or fewer.'),
  validate,
  controller.register,
);

router.post('/login',
  emailRule,
  body('password').isString().isLength({ min: 1, max: 128 }).withMessage('Enter a valid password.')
    .custom((value) => Buffer.byteLength(value, 'utf8') <= 72).withMessage('Enter a valid password.'),
  body('role').isIn(roles).withMessage('Choose a valid account type.'),
  validate,
  controller.login,
);

router.post('/forgot-password', emailRule, validate, controller.forgotPassword);
router.post('/reset-password',
  body('token').isString().isLength({ min: 32, max: 128 }).withMessage('Reset link is invalid.'),
  passwordRule,
  validate,
  controller.resetPassword,
);
router.get('/departments', controller.departments);
router.get('/me', authenticate, controller.me);
router.get('/admin/session', authenticate, authorize('admin'), controller.me);
router.get('/hr/session', authenticate, authorize('hr'), controller.me);
router.get('/employee/session', authenticate, authorize('employee'), controller.me);
router.post('/logout', authenticate, controller.logout);

module.exports = router;