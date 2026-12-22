import { StatusCodes } from 'http-status-codes';
import { UnauthenticatedError } from '../../../utils/errors/index.js';
import {
   registerService,
   verifyEmailOtpService,
   resendEmailOtpService,
   loginService,
   googleLoginService,
   linkGoogleAccountService,
   setPasswordService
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

/**
 * @desc    Resend an email verification OTP and return the updated user payload
 * @param   {import("express").Request} req - Express request containing email in body
 * @param   {import("express").Response} res - Express response returning status OK and user data
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const resendEmailOtpController = async (req, res, next) => {
  try {
    const { email } = req.body;

    const result = await resendEmailOtpService({
      email,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "A new verification code has been sent to your email.",
      user: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Authenticate user credentials and return user details with an access token
 * @param   {import("express").Request} req - Express request containing email and password in body
 * @param   {import("express").Response} res - Express response returning status OK, user profile, and JWT token
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const loginController = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await loginService({
      email,
      password,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Login successful.",
      user: user.user,
      token: user.token,
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Authenticate or register a user using a Google OAuth ID token and return user details with a JWT token
 * @param   {import("express").Request} req - Express request containing idToken in body
 * @param   {import("express").Response} res - Express response returning status OK, user profile, and JWT token
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const googleLoginController = async (req, res, next) => {
  try {
    const { idToken } = req.body;

    const result = await googleLoginService({
      idToken,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Google login successful.",
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Link a Google OAuth account to the authenticated user and return the updated user payload
 * @param   {import("express").Request} req - Express request with authenticated user context and idToken in body
 * @param   {import("express").Response} res - Express response returning status OK and updated user data
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const linkGoogleAccountController = async (req, res, next) => {
  try {
    const userId = req.user?.user_id ?? req.user?.id;
    if (!userId) {
      throw new UnauthenticatedError("Invalid authentication token payload.");
    }

    const { idToken } = req.body;

    const result = await linkGoogleAccountService({
      userId,
      idToken,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Google account linked successfully.",
      user: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Set a local password for an authenticated OAuth-only user and return the updated user payload
 * @param   {import("express").Request} req - Express request with authenticated user context and password in body
 * @param   {import("express").Response} res - Express response returning status OK and updated user data
 * @param   {import("express").NextFunction} next - Express next middleware for error handling
 * @returns {Promise<void>}
 */
export const setPasswordController = async (req, res, next) => {
  try {
    const userId = req.user?.user_id ?? req.user?.id;
    if (!userId) {
      throw new UnauthenticatedError("Invalid authentication token payload.");
    }

    const { password } = req.body;

    const result = await setPasswordService({
      userId,
      password,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Password set successfully. You can now log in with your email and password.",
      user: result,
    });
  } catch (error) {
    next(error);
  }
};
