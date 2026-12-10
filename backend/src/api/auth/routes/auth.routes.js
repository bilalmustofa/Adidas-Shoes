import express from 'express';
import {
  registerController,
  verifyEmailOtpController
} from '../controller/auth.controller.js';
import {
  registerValidation,
  verifyEmailOtpValidation,
} from '../validation/auth.validation.js';

const authRouter = express.Router();

/**
 * @route POST /api/auth/register
 * @desc Register a new user
 * @access Public
 */
authRouter.post('/register', registerValidation, registerController);

/**
 * @route   POST /api/auth/verify-email-otp
 * @desc    Verify user email address using a one-time password (OTP)
 * @access  Public
 */
authRouter.post("/verify-email-otp", verifyEmailOtpValidation, verifyEmailOtpController);

export default authRouter;
