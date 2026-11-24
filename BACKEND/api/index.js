// Vercel serverless entry point.
//
// Local dev still runs through bin/www (a real long-lived http.Server so
// node-cron jobs in jobs/index.js can run in-process). On Vercel there is no
// long-lived process, so this file skips bin/www entirely and just hands the
// Express app to the Node.js serverless runtime — Express apps are valid
// (req, res) handlers, so no adapter is needed.
//
// The in-process cron jobs do NOT run here. Equivalent work is triggered by
// Vercel Cron Jobs (see ../vercel.json) hitting the routes in ../routes/cron.js.
import "dotenv/config";
import app from "../app.js";

export default app;
