import bcrypt from "bcrypt";
import crypto from "crypto";
import { safeExecute } from "../../../../db/config.js";
import transporter from "../../../../db/mail.js";
import generateOtp from "../../../utils/generateOtp.js";
import {
  BadRequestError,
  ServiceUnavailableError,
} from "../../../utils/errors/index.js";

const OTP_PURPOSE = "email_verification";
const OTP_TTL_MINUTES = 5;

const normalizeEmail = (email) => email.trim().toLowerCase();

// Checks if a user exists by email.
export const checkUserExists = async (email) => {
  const normalizedEmail = normalizeEmail(email);
  const sql = "SELECT user_id FROM users WHERE email = ? LIMIT 1";
  const rows = await safeExecute(sql, [normalizedEmail]);
  return rows.length > 0;
};

/**
 * @desc    Create a local user account, generate an email OTP, and send the verification email
 * @param   {Object} params - Registration input data
 * @param   {string} params.first_name - Raw user first name
 * @param   {string} params.last_name - Raw user last name
 * @param   {string} params.email - Raw user email address
 * @param   {string} params.password - Plaintext user password to hash
 * @returns {Promise<{id: number, first_name: string, last_name: string, email: string, email_verified: boolean}>}
 * @throws  {BadRequestError} If a user already exists with the normalized email
 * @throws  {ServiceUnavailableError} If the user and OTP are saved but sending the email fails
 */
export const registerService = async ({
  first_name,
  last_name,
  email,
  password,
}) => {
  const normalizedEmail = normalizeEmail(email);
  const firstName = first_name.trim();
  const lastName = last_name.trim();

  const userExists = await checkUserExists(normalizedEmail);
  if (userExists) {
    throw new BadRequestError("User already exists with this email.");
  }

  // A new salt is generated on every call, so identical passwords do not share a hash.
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);
  const { otp, otpHash } = generateOtp();

  let userId;
  let otpId;

  try {
    const userResult = await safeExecute(
      `INSERT INTO users (
        first_name,
        last_name,
        email,
        password,
        auth_provider,
        email_verified
      ) VALUES (?, ?, ?, ?, 'local', FALSE)`,
      [firstName, lastName, normalizedEmail, hashedPassword],
    );

    userId = userResult.insertId;

    const otpResult = await safeExecute(
      `INSERT INTO email_otp (
        user_id,
        code_hash,
        purpose,
        expires_at
      ) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ${OTP_TTL_MINUTES} MINUTE))`,
      [userId, otpHash, OTP_PURPOSE],
    );

    otpId = otpResult.insertId;
  } catch (error) {
    // The user insert may already have succeeded. Remove it so the email stays free.
    if (userId) {
      await safeExecute("DELETE FROM users WHERE user_id = ?", [userId]);
    }

    if (error?.code === "ER_DUP_ENTRY") {
      throw new BadRequestError("User already exists with this email.");
    }

    throw error;
  }

  try {
    await transporter.sendMail({
      from: `"Adidas" <${process.env.EMAIL_USER}>`,
      to: normalizedEmail,
      subject: "Verify your Adidas account",
      html: `
        <h2>Welcome to Adidas</h2>
        <p>Your email verification code is:</p>
        <h1>${otp}</h1>
        <p>This code expires in ${OTP_TTL_MINUTES} minutes.</p>
      `,
    });
  } catch (error) {
    // The account stays. Drop the unused code so verification can be requested again.
    await safeExecute("DELETE FROM email_otp WHERE otp_id = ?", [otpId]);
    throw new ServiceUnavailableError(
      "Account created, but the verification email could not be sent. Please request a new code.",
    );
  }

  return {
    id: userId,
    first_name: firstName,
    last_name: lastName,
    email: normalizedEmail,
    email_verified: false,
  };
};

/**
 * @desc    Verify a user's email address using a one-time verification OTP
 * @param   {Object} params - Verification input parameters
 * @param   {string} params.email - User email address to verify
 * @param   {string} params.otp - Plaintext OTP submitted by the user
 * @returns {Promise<{user_id: number, first_name: string, last_name: string, email: string, email_verified: boolean}>}
 * @throws  {Error} If the user is missing (404), already verified (400), OTP is missing/expired/invalid (400), or attempts exceed the limit (429)
 */
export const verifyEmailOtpService = async ({ email, otp }) => {
  try {
    // Find user by email
    const users = await safeExecute(
      `SELECT user_id, first_name, last_name, email, email_verified
       FROM users
       WHERE email = ?`,
      [email.trim().toLowerCase()],
    );

    if (users.length === 0) {
      const error = new Error("User not found.");
      error.statusCode = 404;
      throw error;
    }

    const user = users[0];

    // Check whether email is already verified
    if (user.email_verified) {
      const error = new Error("Email is already verified.");
      error.statusCode = 400;
      throw error;
    }

    // Find the latest active verification OTP
    const otps = await safeExecute(
      `SELECT otp_id, code_hash, attempts, expires_at
       FROM email_otp
       WHERE user_id = ?
         AND purpose = 'email_verification'
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
       ORDER BY created_at DESC, otp_id DESC
       LIMIT 1`,
      [user.user_id],
    );

    if (otps.length === 0) {
      const error = new Error(
        "OTP not found. Please request a new verification code.",
      );
      error.statusCode = 400;
      throw error;
    }

    const otpRecord = otps[0];

    // Check OTP expiration
    if (new Date(otpRecord.expires_at) <= new Date()) {
      const error = new Error("OTP has expired. Please request a new code.");
      error.statusCode = 400;
      throw error;
    }

    // Check maximum verification attempts
    if (otpRecord.attempts >= 5) {
      const error = new Error(
        "Too many incorrect attempts. Please request a new OTP.",
      );
      error.statusCode = 429;
      throw error;
    }

    // Hash submitted OTP using SHA-256
    const submittedOtpHash = crypto
      .createHash("sha256")
      .update(otp)
      .digest("hex");

    // Compare submitted hash with database hash
    const storedHash = otpRecord.code_hash;

    const isOtpValid =
      /^[a-f0-9]{64}$/i.test(storedHash) &&
      crypto.timingSafeEqual(
        Buffer.from(submittedOtpHash, "hex"),
        Buffer.from(storedHash, "hex"),
      );

    if (!isOtpValid) {
      await safeExecute(
        `UPDATE email_otp
         SET attempts = attempts + 1
         WHERE otp_id = ?`,
        [otpRecord.otp_id],
      );

      const error = new Error("Invalid OTP. Please try again.");
      error.statusCode = 400;
      throw error;
    }

    // Mark user email as verified
    await safeExecute(
      `UPDATE users
       SET email_verified = TRUE
       WHERE user_id = ?`,
      [user.user_id],
    );

    // Mark OTP as consumed
    await safeExecute(
      `UPDATE email_otp
       SET consumed_at = NOW()
       WHERE otp_id = ?`,
      [otpRecord.otp_id],
    );

    // Return verified user information
    return {
      user_id: user.user_id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      email_verified: true,
    };
  } catch (error) {
    throw error;
  }
};
