
import crypto from "crypto";

const allowedOrigins = [
  process.env.FRONTEND_URL,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
].filter(Boolean);

const csrfMiddleware = (req, res, next) => {
  const requestOrigin = req.headers.origin;

  const safeMethods = ["GET", "HEAD", "OPTIONS"];

  // Validate the request origin.
  if (requestOrigin && !allowedOrigins.includes(requestOrigin)) {
    return res.status(403).json({
      success: false,
      message: "Forbidden. Invalid request origin.",
    });
  }

  // Safe requests do not need CSRF validation.
  if (safeMethods.includes(req.method)) {
    return next();
  }

  // Bearer authentication is validated by authMiddleware
  // on the individual protected routes.
  const authHeader = req.headers.authorization || "";

  if (
    req.authMethod === "bearer" ||
    (authHeader.startsWith("Bearer ") && authHeader.slice(7).trim())
  ) {
    return next();
  }

  // Cookie-authenticated requests must pass CSRF validation.
  const cookieToken = req.cookies?.csrfToken;
  const headerToken = req.headers["x-csrf-token"];

  if (!cookieToken || !headerToken) {
    return res.status(403).json({
      success: false,
      message: "CSRF token missing.",
    });
  }

  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);

  if (
    cookieBuffer.length !== headerBuffer.length ||
    !crypto.timingSafeEqual(cookieBuffer, headerBuffer)
  ) {
    return res.status(403).json({
      success: false,
      message: "Invalid token, please log-in again.",
    });
  }

  next();
};

export default csrfMiddleware;
