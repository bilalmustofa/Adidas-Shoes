import { StatusCodes } from 'http-status-codes';
import { registerService } from "../service/auth.service.js"

// Handles user registration requests.
export const registerController = async (req, res, next) => {
    try {
    const { full_name, email, password, phone } = req.body;

    const newUser = await registerService({
      full_name,
      email,
      password,
      phone,
    });

    res.status(StatusCodes.CREATED).json({
      success: true,
      message: 'User registered successfully.',
      user: newUser,
    });
  } catch (error) {
    next(error);
  }

}