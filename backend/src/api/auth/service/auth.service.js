import bcrypt from "bcrypt";
import crypto from "crypto";
import { safeExecute } from "../../../../db/config.js";
import transporter from "../../../utils/mail.js";
import generateOtp from "../../../utils/generateOtp.js";
import { generateToken } from "../../../utils/jwt.js";
import { verifyGoogleToken } from "./googleAuth.service.js";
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
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
          <h2 style="color: #111827; margin-bottom: 12px;">Adidas Website Email Verification</h2>
          <p>Hello <strong>${firstName}</strong>,</p>
          <p>Use the verification code below to confirm your email address:</p>

          <div style="background-color: #f3f4f6; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #111827;">
              ${otp}
            </span>
          </div>

          <p>This code is valid for <strong>5 minutes</strong>.</p>

          <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 12px 14px; margin: 20px 0; font-size: 13px; color: #78350f;">
            <strong>Tip for future emails:</strong> Automated verification codes sometimes land in your <strong>Spam</strong>, <strong>Junk</strong>, or <strong>Promotions</strong> folder. Please mark this email as <em>"Not Spam"</em> or add <strong>${process.env.EMAIL_USER}</strong> to your contacts so future messages arrive straight in your inbox.
          </div>

          <p style="font-size: 13px; color: #6b7280;">
            If you did not request this verification code, you can safely ignore this email.
          </p>
        </div>
      `,
    });
    
  } catch (error) {
    // The account stays. Drop the unused code so verification can be requested again.
    console.error("Failed to send verification email:", error);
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
    const normalizedEmail = normalizeEmail(email);
    // Find user by email
    const users = await safeExecute(
      `SELECT user_id, first_name, last_name, email, email_verified
       FROM users
       WHERE email = ?`,
      [normalizedEmail],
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

/**
 * @desc    Invalidate active verification OTPs, generate a new OTP, and email it to an unverified user
 * @param   {Object} params - Resend request payload
 * @param   {string} params.email - User email address to resend the verification OTP to
 * @returns {Promise<{user_id: number, first_name: string, last_name: string, email: string, email_verified: boolean}>}
 * @throws  {Error} If the user is not found (404) or the email is already verified (400)
 */
export const resendEmailOtpService = async ({ email }) => {
  try {
    const normalizedEmail = normalizeEmail(email);

    // Find user
    const users = await safeExecute(
      `SELECT user_id, first_name, last_name, email, email_verified
       FROM users
       WHERE email = ?`,
      [normalizedEmail]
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

    // Generate a new OTP
    const { otp, otpHash } = generateOtp();

    // Invalidate previous verification OTPs
    await safeExecute(
      `UPDATE email_otp
       SET invalidated_at = NOW()
       WHERE user_id = ?
         AND purpose = 'email_verification'
         AND consumed_at IS NULL
         AND invalidated_at IS NULL`,
      [user.user_id]
    );

    // Store new OTP hash
    await safeExecute(
      `INSERT INTO email_otp (
          user_id,
          code_hash,
          purpose,
          expires_at
       ) VALUES (?, ?, 'email_verification',
          DATE_ADD(NOW(), INTERVAL 5 MINUTE))`,
      [user.user_id, otpHash]
    );

    // Send new OTP to user's email
    await transporter.sendMail({
      from: `"Adidas" <${process.env.EMAIL_USER}>`,
      to: normalizedEmail,
      subject: "Verify your Adidas account",
      text: `Hello ${user.first_name},\n\nYour Adidas Website verification code is: ${otp}\n\nThis code expires in 5 minutes.\n\nCan't find future emails from us? Check your Spam, Junk, or Promotions folder and mark this address as "Not Spam" so future codes arrive directly in your inbox.\n\nIf you did not request this code, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
          <h2 style="color: #111827; margin-bottom: 12px;">Adidas Website Email Verification</h2>
          <p>Hello <strong>${user.first_name}</strong>,</p>
          <p>Use the verification code below to confirm your email address:</p>

          <div style="background-color: #f3f4f6; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #111827;">
              ${otp}
            </span>
          </div>

          <p>This code is valid for <strong>5 minutes</strong>.</p>

          <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 12px 14px; margin: 20px 0; font-size: 13px; color: #78350f;">
            <strong>Tip for future emails:</strong> Automated verification codes sometimes land in your <strong>Spam</strong>, <strong>Junk</strong>, or <strong>Promotions</strong> folder. Please mark this email as <em>"Not Spam"</em> or add <strong>${process.env.EMAIL_USER}</strong> to your contacts so future messages arrive straight in your inbox.
          </div>

          <p style="font-size: 13px; color: #6b7280;">
            If you did not request this verification code, you can safely ignore this email.
          </p>
        </div>
      `,
    });

    // Return user information
    return {
      user_id: user.user_id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      email_verified: false
    };

  } catch (error) {
    throw error;
  }
};

/**
 * @desc    Authenticate a local user with email and password and issue a signed JWT token
 * @param   {Object} params - Login credentials
 * @param   {string} params.email - User email address
 * @param   {string} params.password - Plaintext user password to verify
 * @returns {Promise<{user: {user_id: number, first_name: string, last_name: string, email: string, email_verified: boolean}, token: string}>}
 * @throws  {Error} If credentials are invalid (401), account uses OAuth without a local password (400), or email is unverified (403)
 */
export const loginService = async ({ email, password }) => {
  try {
    // Normalize email
    const normalizedEmail = normalizeEmail(email);

    // Find user by email
    const users = await safeExecute(
      `SELECT
          user_id,
          first_name,
          last_name,
          email,
          password,
          auth_provider,
          email_verified
       FROM users
       WHERE email = ?`,
      [normalizedEmail]
    );

    if (users.length === 0) {
      const error = new Error("Invalid email or password.");
      error.statusCode = 401;
      throw error;
    }

    const user = users[0];

    // Check whether user has a local password
    if (!user.password) {
      const error = new Error(
        "This account uses Google sign-in. Please continue with Google."
      );
      error.statusCode = 400;
      throw error;
    }

    // Compare password with stored password hash
    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      const error = new Error("Invalid email or password.");
      error.statusCode = 401;
      throw error;
    }

    // Check email verification
    if (!user.email_verified) {
      const error = new Error(
        "Please verify your email before logging in."
      );
      error.statusCode = 403;
      throw error;
    }

    // Generate JWT token
    const token = generateToken({
      user_id: user.user_id,
      email: user.email,
    });

    // Return user information and token
    return {
      user: {
        user_id: user.user_id,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        email_verified: user.email_verified
      },
      token
    };

  } catch (error) {
    throw error;
  }
};

/**
 * @desc    Verify a Google ID token, find or create a Google-authenticated user, and issue a JWT token
 * @param   {Object} params - Google login input payload
 * @param   {string} params.idToken - Google OAuth ID token from the client
 * @returns {Promise<{user: {user_id: number, first_name: string, last_name: string, email: string, auth_provider: string, email_verified: boolean, profile_picture: string | null}, token: string}>}
 * @throws  {Error} If the Google token is invalid or an unlinked local account already uses the email (409)
 */
export const googleLoginService = async ({ idToken }) => {
  // Verify the Google ID token
  const googleUser = await verifyGoogleToken(idToken);

  // Check whether this Google account already exists
  const existingGoogleUsers = await safeExecute(
    `SELECT user_id, first_name, last_name, email,
            password, google_id, auth_provider,
            email_verified, profile_picture
     FROM users
     WHERE google_id = ?`,
    [googleUser.google_id]
  );

  let user = existingGoogleUsers[0];

  // If the Google account does not exist, check the email
  if (!user) {
    const existingEmailUsers = await safeExecute(
      `SELECT user_id, email, google_id
       FROM users
       WHERE email = ?`,
      [googleUser.email]
    );

    // Do not automatically link accounts based only on email
    if (existingEmailUsers.length > 0) {
      const error = new Error(
        "An account with this email already exists. Please log in with your existing method and link your Google account."
      );
      error.statusCode = 409;
      throw error;
    }

    // Create a new Google user
    const result = await safeExecute(
      `INSERT INTO users
       (first_name, last_name, email, google_id,
        auth_provider, email_verified, profile_picture)
       VALUES (?, ?, ?, ?, 'google', TRUE, ?)`,
      [
        googleUser.first_name,
        googleUser.last_name,
        googleUser.email,
        googleUser.google_id,
        googleUser.profile_picture,
      ]
    );

    // Get the newly created user
    const newUsers = await safeExecute(
      `SELECT user_id, first_name, last_name, email,
              auth_provider, email_verified, profile_picture
       FROM users
       WHERE user_id = ?`,
      [result.insertId]
    );

    user = newUsers[0];
  }

  // Generate your application's JWT
  const token = generateToken({
    user_id: user.user_id,
    email: user.email,
 })

  // Return user information and token
  return {
    user: {
      user_id: user.user_id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      auth_provider: user.auth_provider,
      email_verified: user.email_verified,
      profile_picture: user.profile_picture,
    },
    token,
  };
};

/**
 * @desc    Verify a Google ID token and link the Google account to an authenticated user
 * @param   {Object} params - Account linking payload
 * @param   {number} params.userId - Authenticated user ID from session/JWT context
 * @param   {string} params.idToken - Google OAuth ID token from the client
 * @returns {Promise<{user_id: number, first_name: string, last_name: string, email: string, auth_provider: string, email_verified: boolean, profile_picture: string | null}>}
 * @throws  {Error} If userId is missing (401), user is not found (404), Google account/email conflicts (409), or email mismatches (400)
 */
export const linkGoogleAccountService = async ({ userId, idToken }) => {
  if (!userId) {
    const error = new Error("Authenticated user ID is missing.");
    error.statusCode = 401;
    throw error;
  }

  // Verify Google ID token
  const googleUser = await verifyGoogleToken(idToken);

  //  Find the logged-in user
  const users = await safeExecute(
    `SELECT user_id, email, google_id, auth_provider
     FROM users
     WHERE user_id = ?`,
    [userId]
  );

  const user = users[0];

  if (!user) {
    const error = new Error("User account not found.");
    error.statusCode = 404;
    throw error;
  }

  //  Check whether this user already has a Google account linked
  if (user.google_id) {
    const error = new Error(
      user.google_id === googleUser.google_id
        ? "This Google account is already linked to your account."
        : "Your account is already linked to another Google account."
    );
    error.statusCode = 409;
    throw error;
  }

  // Check whether this Google account is already linked to another user
  const googleUsers = await safeExecute(
    `SELECT user_id
     FROM users
     WHERE google_id = ?`,
    [googleUser.google_id]
  );

  if (googleUsers.length > 0) {
    const error = new Error(
      "This Google account is already linked to an account."
    );
    error.statusCode = 409;
    throw error;
  }

  // Check whether Google email matches the logged-in account
  if (normalizeEmail(user.email) !== normalizeEmail(googleUser.email)) {
    const error = new Error(
      "Your Google email must match your Adidas account email."
    );
    error.statusCode = 400;
    throw error;
  }

  // Link Google account
  try {
    await safeExecute(
      `UPDATE users
       SET google_id = ?,
           auth_provider = CASE WHEN password IS NOT NULL THEN 'both' ELSE 'google' END,
           profile_picture = COALESCE(profile_picture, ?)
       WHERE user_id = ?`,
      [
        googleUser.google_id,
        googleUser.profile_picture,
        userId,
      ]
    );
  } catch (error) {
    if (error?.code === "ER_DUP_ENTRY") {
      const conflictError = new Error(
        "This Google account is already linked to an account."
      );
      conflictError.statusCode = 409;
      throw conflictError;
    }
    throw error;
  }

  // Get updated user
  const updatedUsers = await safeExecute(
    `SELECT user_id, first_name, last_name, email,
            auth_provider, email_verified, profile_picture
     FROM users
     WHERE user_id = ?`,
    [userId]
  );

  return updatedUsers[0];
};

/**
 * @desc    Set a local password for an authenticated OAuth-only user so they can also log in with email and password
 * @param   {Object} params - Set password input payload
 * @param   {number} params.userId - Authenticated user ID from JWT
 * @param   {string} params.password - Plaintext password to hash and store
 * @returns {Promise<{user_id: number, first_name: string, last_name: string, email: string, auth_provider: string, email_verified: boolean, profile_picture: string | null}>}
 * @throws  {Error} If userId is missing (401), user is not found (404), or a password is already set (409)
 */
export const setPasswordService = async ({ userId, password }) => {
  if (!userId) {
    const error = new Error("Authenticated user ID is missing.");
    error.statusCode = 401;
    throw error;
  }

  // Find the logged-in user
  const users = await safeExecute(
    `SELECT user_id, password, google_id, auth_provider
     FROM users
     WHERE user_id = ?`,
    [userId]
  );

  const user = users[0];

  if (!user) {
    const error = new Error("User account not found.");
    error.statusCode = 404;
    throw error;
  }

  // Prevent overwriting an existing local password via this endpoint
  if (user.password) {
    const error = new Error("A password is already set for this account.");
    error.statusCode = 409;
    throw error;
  }

  // Hash the new password with a unique salt
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  // Save password and update auth_provider atomically (only if still NULL)
  const updateResult = await safeExecute(
    `UPDATE users
     SET password = ?,
         auth_provider = CASE WHEN google_id IS NOT NULL THEN 'both' ELSE 'local' END
     WHERE user_id = ? AND password IS NULL`,
    [hashedPassword, userId]
  );

  if (updateResult.affectedRows === 0) {
    const error = new Error("A password is already set for this account.");
    error.statusCode = 409;
    throw error;
  }

  // Return updated user profile (never include password hash)
  const updatedUsers = await safeExecute(
    `SELECT user_id, first_name, last_name, email,
            auth_provider, email_verified, profile_picture
     FROM users
     WHERE user_id = ?`,
    [userId]
  );

  return updatedUsers[0];
};


