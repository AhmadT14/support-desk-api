import express, { type Request, type Response } from "express";
import { validate } from "../middlewares/validate.js";
import { LogInBody, logInSchema } from "../domain/schemas.js";
import { logIn } from "../services/authService.js";

export const authRouter = express.Router();

authRouter.post(
  "/login",
  validate({ body: logInSchema }),
  async (req: Request, res: Response) => {
    const token = await logIn(req.body as LogInBody);
    res.cookie("access_token", token, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/events/stream"
    });
    res.status(200).json({ token });
  }
);
