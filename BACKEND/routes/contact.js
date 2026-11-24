import { Router } from "express";
import { submitContact } from "../controllers/contact.controller.js";
import { publicFormThrottle } from "../middleware/publicFormThrottle.js";

const router = Router();

router.post("/", publicFormThrottle("contact"), submitContact);

export default router;
