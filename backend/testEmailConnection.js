import "dotenv/config";
import { verifyEmailConnection } from "./utils/emailService.js";

try {
  await verifyEmailConnection();
  console.log("SMTP connection successful!");
  process.exit(0);
} catch (error) {
  console.error("SMTP connection failed:", error.message);
  process.exit(1);
}
