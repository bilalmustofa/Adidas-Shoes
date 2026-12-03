import express from 'express';
import {
  registerController,
} from '../controller/auth.controller.js';

const authRouter = express.Router();

/**
 * @route POST /api/auth/register
 * @desc Register a new user
 * @access Public
 */
router.post('/register', registerController);

export default authRouter;
