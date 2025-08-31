import express from 'express';
import { body } from 'express-validator';
import {
  getPosts,
  getPostBySlug,
  createPost,
  updatePost,
  deletePost,
  getUserPosts,
  getAdminPosts,
  toggleFeatured
} from '../controllers/postController.js';
import { auth, authorAuth, adminAuth } from '../middleware/auth.js';

const router = express.Router();

// Validation rules
const postValidation = [
  body('title')
    .trim()
    .isLength({ min: 3, max: 200 })
    .withMessage('Title must be between 3 and 200 characters'),
  body('content')
    .isLength({ min: 50 })
    .withMessage('Content must be at least 50 characters'),
  body('tags')
    .optional()
    .isArray()
    .withMessage('Tags must be an array'),
  body('metaDescription')
    .optional()
    .isLength({ max: 300 })
    .withMessage('Meta description must be less than 300 characters'),
  body('status')
    .optional()
    .isIn(['draft', 'published', 'archived'])
    .withMessage('Invalid status'),
  body('isFeatured')
    .optional()
    .isBoolean()
    .withMessage('isFeatured must be a boolean')
];

// Public routes
router.get('/', getPosts);
router.get('/:slug', getPostBySlug);

// Protected routes
router.post('/', auth, authorAuth, postValidation, createPost);
router.put('/:id', auth, postValidation, updatePost);
router.delete('/:id', auth, deletePost);
router.get('/user/:userId', auth, getUserPosts);

// Admin routes
router.get('/admin/all', auth, adminAuth, getAdminPosts);
router.patch('/:id/featured', auth, adminAuth, toggleFeatured);

export default router;