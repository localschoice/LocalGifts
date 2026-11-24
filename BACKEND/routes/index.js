import { Router } from "express";

const router = Router();

router.get("/", function (req, res) {
  res.json({
    name: "Local Choice Backend",
    status: "ok",
    message: "Server is running",
  });
});

export default router;
