import express, { type Request, type Response } from "express";
import { validate } from "../middlewares/validate.js";
import { LogInBody, logInSchema } from "../domain/schemas.js";
import { logIn } from "../services/authService.js";
import jwt from "jsonwebtoken";

export const authRouter = express.Router();

authRouter.post(
  "/login",
  validate({ body: logInSchema }),
  async (req: Request, res: Response) => {
    const token = await logIn(req.body as LogInBody);
    const { exp } = jwt.decode(token) as { exp: number };
    res.cookie("access_token", token, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/events/stream",
      expires: new Date(exp * 1000)
    });
    res.status(200).json({ token });
  }
);
