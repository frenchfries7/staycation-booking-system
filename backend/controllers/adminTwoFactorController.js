import jwt from "jsonwebtoken";
import QRCode from "qrcode";
import { generateSecret, generateURI } from "otplib";
import User from "../models/user.js";
import { encryptSecret } from "../utils/twoFactorCrypto.js";
import { verify } from "otplib";
import { decryptSecret } from "../utils/twoFactorCrypto.js";

const verifySetupToken = (req) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    return null;
  }

  try {
    const decoded = jwt.verify(
      authHeader.slice(7).trim(),
      process.env.JWT_SECRET,
      { algorithms: ["HS256"] },
    );

    if (decoded.purpose !== "admin-2fa-setup" || !decoded.userId) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
};

export const setupAdminTwoFactor = async (req, res) => {
  try {
    const decoded = verifySetupToken(req);

    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired 2FA setup session.",
      });
    }

    const user = await User.findOne({
      _id: decoded.userId,
      role: "admin",
      emailVerified: true,
      twoFactorEnabled: false,
    });

    if (!user) {
      return res.status(403).json({
        success: false,
        message: "Admin account is not eligible for 2FA setup.",
      });
    }

    const secret = generateSecret();

    const uri = generateURI({
      issuer: "Staycation Booking System",
      label: user.email,
      secret,
    });

    const qrCodeDataUrl = await QRCode.toDataURL(uri);

    user.twoFactorPendingSecretEncrypted = encryptSecret(secret);
    user.twoFactorPendingExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Scan the QR code using Google Authenticator.",
      qrCode: qrCodeDataUrl,
    });
  } catch (error) {
    console.error("Admin 2FA setup error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to initialize 2FA setup.",
    });
  }
};
export const confirmAdminTwoFactor = async (req, res) => {
  try {
    const decoded = verifySetupToken(req);

    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired setup token.",
      });
    }

    const { otp } = req.body;

    if (!/^\d{6}$/.test(String(otp || ""))) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid 6-digit authenticator code.",
      });
    }

    const user = await User.findOne({
      _id: decoded.userId,
      role: "admin",
      emailVerified: true,
      twoFactorEnabled: false,
      twoFactorPendingExpiresAt: { $gt: new Date() },
    }).select("+twoFactorPendingSecretEncrypted +twoFactorPendingExpiresAt");

    if (!user || !user.twoFactorPendingSecretEncrypted) {
      return res.status(400).json({
        success: false,
        message: "2FA setup expired or not found. Generate a new QR code.",
      });
    }

    const secret = decryptSecret(user.twoFactorPendingSecretEncrypted);

    const result = await verify({
      secret,
      token: String(otp),
    });

    if (!result.valid) {
      return res.status(400).json({
        success: false,
        message: "Invalid authenticator code. Try again.",
      });
    }

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        twoFactorEnabled: false,
        twoFactorPendingSecretEncrypted: user.twoFactorPendingSecretEncrypted,
        twoFactorPendingExpiresAt: { $gt: new Date() },
      },
      {
        $set: {
          twoFactorSecretEncrypted: user.twoFactorPendingSecretEncrypted,
          twoFactorEnabled: true,
        },
        $unset: {
          twoFactorPendingSecretEncrypted: "",
          twoFactorPendingExpiresAt: "",
        },
      },
      { new: true },
    );

    if (!updatedUser) {
      return res.status(409).json({
        success: false,
        message: "2FA setup has changed. Please try again.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Admin two-factor authentication enabled successfully.",
    });
  } catch (error) {
    console.error("Confirm Admin 2FA Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to confirm two-factor authentication.",
    });
  }
};
