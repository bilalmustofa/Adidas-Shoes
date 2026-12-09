import { StatusCodes } from 'http-status-codes';
import {
   registerService,
 } from "../service/auth.service.js"

// Handles user registration requests.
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