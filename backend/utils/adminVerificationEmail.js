import sendEmail from "./emailService.js";

const sendAdminVerificationEmail = async (email, otp) => {
  const expiryMinutes = process.env.EMAIL_OTP_TTL_MINUTES || "10";

  return sendEmail({
    to: email,
    subject: "Staycation Admin - Email Verification",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto;">
        <h2>Staycation Admin Verification</h2>

        <p>
          Use the verification code below to verify your admin email address.
        </p>

        <h1 style="letter-spacing: 8px; text-align: center;">
          ${otp}
        </h1>

        <p>
          This code expires in ${expiryMinutes} minutes.
        </p>

        <p>
          If you did not request this verification, please ignore this email.
        </p>

        <hr />

        <small>Staycation Booking System</small>
      </div>
    `,
  });
};

export default sendAdminVerificationEmail;
