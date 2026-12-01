import bcrypt from "bcryptjs";
import crypto from "crypto";
import User from "../models/user.js";
import jwt from "jsonwebtoken";
import {
  generateEmailOtp,
  hashEmailOtp,
  getEmailOtpExpiry,
  getEmailOtpMaxAttempts,
} from "../utils/emailOtp.js";
import sendAdminVerificationEmail from "../utils/adminVerificationEmail.js";

const verifyRegistrationKey = (providedKey) => {
  const expectedKey = process.env.ADMIN_REGISTRATION_KEY;

  if (!expectedKey || typeof providedKey !== "string") {
    return false;
  }

  const provided = Buffer.from(providedKey);
  const expected = Buffer.from(expectedKey);

  return (
    provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected)
  );
};

export const registerAdmin = async (req, res) => {
  let createdUser;

  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email?.trim().toLowerCase();

    if (!verifyRegistrationKey(req.get("x-admin-registration-key"))) {
      return res.status(403).json({
        success: false,
        message: "Invalid admin registration authorization.",
      });
    }

    if (!name?.trim() || !normalizedEmail || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email, and password are required.",
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (password.length < 12) {
      return res.status(400).json({
        success: false,
        message: "Admin password must be at least 12 characters.",
      });
    }

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const otp = generateEmailOtp();

    createdUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "admin",
      emailVerified: false,
      emailVerificationOtpHash: hashEmailOtp(normalizedEmail, otp),
      emailVerificationOtpExpiresAt: getEmailOtpExpiry(),
      emailVerificationOtpAttempts: 0,
      twoFactorEnabled: false,
    });

    await sendAdminVerificationEmail(normalizedEmail, otp);

    return res.status(201).json({
      success: true,
      message:
        "Admin registration created. Check your email for the verification OTP.",
    });
  } catch (error) {
    console.error("Admin registration error:", error.message);

    if (createdUser) {
      await User.deleteOne({ _id: createdUser._id }).catch(() => {});
    }

    return res.status(500).json({
      success: false,
      message: "Admin registration failed. Please try again.",
    });
  }
};

export const verifyAdminEmail = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const normalizedEmail = email?.trim().toLowerCase();

    if (!normalizedEmail || typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: "A valid email and 6-digit OTP are required.",
      });
    }

    const maxAttempts = getEmailOtpMaxAttempts();

    const user = await User.findOne({
      email: normalizedEmail,
      role: "admin",
      emailVerified: false,
    }).select(
      "+emailVerificationOtpHash +emailVerificationOtpExpiresAt +emailVerificationOtpAttempts",
    );

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired verification request.",
      });
    }

    if (
      user.emailVerificationOtpAttempts >= maxAttempts ||
      !user.emailVerificationOtpHash ||
      !user.emailVerificationOtpExpiresAt ||
      user.emailVerificationOtpExpiresAt <= new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: "OTP is expired or maximum attempts reached.",
      });
    }

    const submittedHash = hashEmailOtp(normalizedEmail, otp);

    const storedBuffer = Buffer.from(user.emailVerificationOtpHash, "hex");

    const submittedBuffer = Buffer.from(submittedHash, "hex");

    const isMatch =
      storedBuffer.length === submittedBuffer.length &&
      crypto.timingSafeEqual(storedBuffer, submittedBuffer);

    if (!isMatch) {
      await User.updateOne(
        {
          _id: user._id,
          emailVerified: false,
          emailVerificationOtpAttempts: { $lt: maxAttempts },
        },
        {
          $inc: { emailVerificationOtpAttempts: 1 },
        },
      );

      return res.status(400).json({
        success: false,
        message: "Invalid or expired verification request.",
      });
    }

    const result = await User.updateOne(
      {
        _id: user._id,
        emailVerified: false,
        emailVerificationOtpHash: user.emailVerificationOtpHash,
        emailVerificationOtpExpiresAt: { $gt: new Date() },
        emailVerificationOtpAttempts: { $lt: maxAttempts },
      },
      {
        $set: {
          emailVerified: true,
        },
        $unset: {
          emailVerificationOtpHash: "",
          emailVerificationOtpExpiresAt: "",
          emailVerificationOtpAttempts: "",
        },
      },
    );

    if (result.modifiedCount !== 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired verification request.",
      });
    }

    const setupToken = jwt.sign(
      {
        userId: user._id.toString(),
        purpose: "admin-2fa-setup",
      },
      process.env.JWT_SECRET,
      {
        algorithm: "HS256",
        expiresIn: "10m",
      },
    );

    return res.status(200).json({
      success: true,
      message: "Admin email verified successfully. Proceed to 2FA setup.",
      setupToken,
    });
  } catch (error) {
    console.error("Admin email verification error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Email verification failed.",
    });
  }
};
export const createAdminSetupToken = async (req, res) => {
  try {
    const { email } = req.body;
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!verifyRegistrationKey(req.get("x-admin-registration-key"))) {
      return res.status(403).json({
        success: false,
        message: "Invalid admin registration authorization.",
      });
    }

    if (!normalizedEmail) {
      return res.status(400).json({
        success: false,
        message: "Email is required.",
      });
    }

    const user = await User.findOne({
      email: normalizedEmail,
      role: "admin",
      emailVerified: true,
      twoFactorEnabled: false,
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Verified admin account not found or 2FA is already enabled.",
      });
    }

    const setupToken = jwt.sign(
      {
        userId: user._id.toString(),
        purpose: "admin-2fa-setup",
      },
      process.env.JWT_SECRET,
      {
        algorithm: "HS256",
        expiresIn: "10m",
      },
    );

    return res.status(200).json({
      success: true,
      message: "Temporary 2FA setup token created.",
      setupToken,
    });
  } catch (error) {
    console.error("Admin setup token error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to create 2FA setup token.",
    });
  }
};
