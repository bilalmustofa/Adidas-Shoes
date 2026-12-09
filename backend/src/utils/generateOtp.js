import crypto from "crypto";

/**
 * Builds a one-time code for email verification.
 * The plain code is only returned so it can be emailed.
 * The database stores the SHA-256 digest, which fits `email_otp.code_hash` (CHAR(64)).
 */
const generateOtp = () => {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const otpHash = crypto.createHash("sha256").update(otp).digest("hex");

  return { otp, otpHash };
};

export default generateOtp;
