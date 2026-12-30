// Entry point: connects to the database, then starts the HTTP + Socket.io server.

import http from "http";
import mongoose from "mongoose";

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

  // Graceful shutdown: when Docker/the host asks us to stop (SIGTERM) or
  // the developer presses Ctrl+C (SIGINT), finish current requests first.
  let shuttingDown = false;

  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down...`);

    // Safety net: force exit if something hangs (e.g. open websockets)
    const forceTimer = setTimeout(() => {
      console.error("Shutdown took too long, forcing exit");
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    // Stop accepting new connections, then close the database
    httpServer.close(async () => {
      try {
        await mongoose.disconnect();
        console.log("Shutdown complete");
        process.exit(0);
      } catch (error) {
        console.error("Error while closing the database:", error.message);
        process.exit(1);
      }
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

startServer().catch((error) => {
  console.error("Failed to start server:", error.message);
  process.exit(1);
});
