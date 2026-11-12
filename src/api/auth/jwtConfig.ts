import { env } from "../../config/envValidationSchema.js";
import type { JwtConfig } from "./jwt.js";

export const jwtConfig: JwtConfig = {
  secret: env.JWT_SECRET,
  expiresIn: env.JWT_EXPIRES_IN
};
