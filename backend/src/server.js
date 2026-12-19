// Entry point: connects to the database, then starts the HTTP server.

import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";

const startServer = async () => {
  await connectDB();

  app.listen(env.port, () => {
    console.log(`ScanDine API running on http://localhost:${env.port} (${env.nodeEnv})`);
  });
};

startServer();
