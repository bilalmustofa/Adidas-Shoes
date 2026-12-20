/**
 * @file    Google OAuth Token Verification Utility
 * @desc    Verifies Google ID tokens against the configured Google Client ID and extracts normalized user profile claims
 * @module  utils/verifyGoogleToken
 */

import { OAuth2Client } from "google-auth-library";

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

/**
 * @desc    Verify a Google OAuth ID token and return normalized user profile claims
 * @param   {string} idToken - Raw JWT ID token issued by Google Sign-In on the client
 * @returns {Promise<{google_id: string, email: string, first_name: string, last_name: string, profile_picture: string | null}>}
 * @throws  {Error} If the token is invalid/expired, required claims are missing, or the Google email is unverified (401)
 */
export const verifyGoogleToken = async (idToken) => {
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (!payload || !payload.email || !payload.sub) {
      const error = new Error("Invalid Google account information.");
      error.statusCode = 401;
      throw error;
    }

    if (!payload.email_verified) {
      const error = new Error("Please verify your Google email first.");
      error.statusCode = 401;
      throw error;
    }

    return {
      google_id: payload.sub,
      email: payload.email.toLowerCase(),
      first_name: payload.given_name || "",
      last_name: payload.family_name || "",
      profile_picture: payload.picture || null,
    };
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }

    const invalidTokenError = new Error(
      "Invalid or expired Google ID token."
    );
    invalidTokenError.statusCode = 401;
    throw invalidTokenError;
  }
};
