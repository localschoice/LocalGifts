import { Router } from "express";
import { submitInitiativeTip } from "../controllers/initiative-tip.controller.js";

const router = Router();

router.post("/", submitInitiativeTip);

export default router;
