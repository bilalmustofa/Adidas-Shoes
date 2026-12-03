import express from "express";
import authRouter from "./auth/routes/auth.routes.js";


// Initialize the master Express router instance
export const mainRouter = express.Router();

/**
 * Authentication Routes
 * Mounts all authentication endpoints under `/api/auth`
 */
mainRouter.use("/auth", authRouter);


export default mainRouter;