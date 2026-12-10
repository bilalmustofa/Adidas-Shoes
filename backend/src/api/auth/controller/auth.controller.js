import { StatusCodes } from 'http-status-codes';
import {
   registerService,
   verifyEmailOtpService
 } from "../service/auth.service.js"

/**
 * @desc    Register a new user account and prompt email verification
 * @param   {import("express").Request} req - Express request containing first_name, last_name, email, and password in body
 * @param   {import("express").Response} res - Express response returning status CREATED and the created user
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const registerController = async (req, res, next) => {
    try {
    const { first_name, last_name, email, password } = req.body;

    const newUser = await registerService({
      first_name,
      last_name,
      email,
      password,
    });

    res.status(StatusCodes.CREATED).json({
      success: true,
      message: 'Registration successful. Please verify your email.',
      user: newUser,
    });
  } catch (error) {
    next(error);
  }

}

/**
 * @desc    Verify user email using OTP and return the verified user payload
 * @param   {import("express").Request} req - Express request containing email and otp in body
 * @param   {import("express").Response} res - Express response returning status OK and user data
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const verifyEmailOtpController = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    const result = await verifyEmailOtpService({
      email,
      otp,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Email verified successfully.",
      user: result,
    });
  } catch (error) {
    next(error);
  }
};

