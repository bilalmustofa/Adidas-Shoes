/**
 * @file    Google OAuth Token Verification Utility
 * @desc    Verifies Google ID tokens against the configured Google Client ID and extracts normalized user profile claims
 * @module  utils/verifyGoogleToken
 */

import { OAuth2Client } from "google-auth-library";

const googleClient = new OAuth2Client();

/**
 * @desc    Verify a Google OAuth ID token and return normalized user profile claims
 * @param   {string} idToken - Raw JWT ID token issued by Google Sign-In on the client
 * @returns {Promise<{google_id: string, email: string, first_name: string, last_name: string, profile_picture: string | null}>}
 * @throws  {Error} If the token is missing (400), Google OAuth is misconfigured (500), or the token/email is invalid/unverified (401)
 */
export const verifyGoogleToken = async (idToken) => {
  if (!idToken || typeof idToken !== "string" || !idToken.trim()) {
    const error = new Error("Google ID token is required.");
    error.statusCode = 400;
    throw error;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const error = new Error(
      "Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID)."
    );
    error.statusCode = 500;
    throw error;
  }

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: idToken.trim(),
      audience: clientId,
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
      email: payload.email.trim().toLowerCase(),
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
