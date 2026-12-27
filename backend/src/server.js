// Entry point: connects to the database, then starts the HTTP + Socket.io server.

import http from "http";

import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { initSocket } from "./socket/index.js";

const startServer = async () => {
  await connectDB();

  // Socket.io needs the raw HTTP server, so we create it ourselves
  // (app.listen() would hide it from us).
  const httpServer = http.createServer(app);
  initSocket(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`ScanDine API running on http://localhost:${env.port} (${env.nodeEnv})`);
  });
};

startServer();