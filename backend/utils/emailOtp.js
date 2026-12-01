import crypto from "crypto";

export const generateEmailOtp = () => {
  return crypto.randomInt(0, 1000000).toString().padStart(6, "0");
};

export const hashEmailOtp = (email, otp) => {
  const secret = process.env.OTP_HASH_SECRET;

  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) {
    throw new Error("OTP_HASH_SECRET must be a valid 32-byte hexadecimal key.");
  }

  return crypto
    .createHmac("sha256", Buffer.from(secret, "hex"))
    .update(`${email.trim().toLowerCase()}:${otp}`)
    .digest("hex");
};

export const getEmailOtpExpiry = () => {
  const ttlMinutes = Number(process.env.EMAIL_OTP_TTL_MINUTES);

  if (!Number.isInteger(ttlMinutes) || ttlMinutes <= 0) {
    throw new Error("EMAIL_OTP_TTL_MINUTES must be a positive integer.");
  }

  return new Date(Date.now() + ttlMinutes * 60 * 1000);
};

export const getEmailOtpMaxAttempts = () => {
  const maxAttempts = Number(process.env.EMAIL_OTP_MAX_ATTEMPTS);

  if (!Number.isInteger(maxAttempts) || maxAttempts <= 0) {
    throw new Error("EMAIL_OTP_MAX_ATTEMPTS must be a positive integer.");
  }

  return maxAttempts;
};
