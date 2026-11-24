import { Router } from "express";
import { submitPlaceTip } from "../controllers/place-tip.controller.js";

const router = Router();

router.post("/", submitPlaceTip);

export default router;
