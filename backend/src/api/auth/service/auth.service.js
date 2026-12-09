import bcrypt from "bcrypt";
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
 * Registers a local account and starts email verification.
 *
 * The plain OTP is emailed once and never written to MySQL.
 * Only its SHA-256 hash is stored in `email_otp`, and it expires in 5 minutes.
 * Both writes go through `safeExecute`. If the OTP insert fails, the new
 * user row is removed so registration can be tried again.
 * If the email cannot be sent, that OTP row is deleted so a later request
 * can issue a fresh code.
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
      [firstName, lastName, normalizedEmail, hashedPassword]
    );

    userId = userResult.insertId;

    const otpResult = await safeExecute(
      `INSERT INTO email_otp (
        user_id,
        code_hash,
        purpose,
        expires_at
      ) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ${OTP_TTL_MINUTES} MINUTE))`,
      [userId, otpHash, OTP_PURPOSE]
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
      "Account created, but the verification email could not be sent. Please request a new code."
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
