import type { AuthUser } from "../auth/jwt.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
