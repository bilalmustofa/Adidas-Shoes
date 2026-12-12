
import { OAuth2Client } from "google-auth-library";

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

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
