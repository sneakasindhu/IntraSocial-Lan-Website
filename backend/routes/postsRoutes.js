const { Router } = require('express');
const { body, param, validationResult } = require('express-validator');
const controller = require('../controllers/postsController');
const { authenticate } = require('../middleware/auth');

const router = Router();

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0].msg });
  }
  return next();
}

const postId = param('postId').isInt({ min: 1 }).withMessage('Post ID is invalid.');
const postBody = body('body').isString().trim().isLength({ min: 1, max: 5000 }).withMessage('Post must contain 1 to 5000 characters.');
const commentBody = body('body').isString().trim().isLength({ min: 1, max: 2000 }).withMessage('Comment must contain 1 to 2000 characters.');

router.get('/', authenticate, controller.list);
router.post('/', authenticate, postBody, validate, controller.create);
router.put('/:postId', authenticate, postId, postBody, validate, controller.update);
router.delete('/:postId', authenticate, postId, validate, controller.remove);
router.post('/:postId/likes', authenticate, postId, validate, controller.like);
router.delete('/:postId/likes', authenticate, postId, validate, controller.unlike);
router.get('/:postId/comments', authenticate, postId, validate, controller.listComments);
router.post(
  '/:postId/comments',
  authenticate,
  postId,
  commentBody,
  body('parentId').optional({ nullable: true, checkFalsy: true }).isInt({ min: 1 }).withMessage('Reply target is invalid.'),
  validate,
  controller.createComment,
);

module.exports = router;
