// Socket.io = real-time connection between the server and the browsers.
// It lets the kitchen dashboard get new orders instantly (no refresh),
// and lets customers see their order status change live.
//
// We use "rooms" so each message reaches only the right people:
//   "admins"           -> everyone logged in to the admin dashboard
//   "session:<id>"     -> the customers sitting at one table

import { Server } from "socket.io";

import { env } from "../config/env.js";
import { Admin } from "../models/Admin.js";
import { Session } from "../models/Session.js";
import { verifyToken } from "../utils/token.js";
import { verifyCustomerToken } from "../utils/customerToken.js";

export const ADMIN_ROOM = "admins";
export const sessionRoom = (sessionId) => `session:${sessionId}`;

let io = null; // set when initSocket() runs

// Checks WHO is connecting. The browser must send its token while connecting:
//   io(url, { auth: { type: "admin" | "customer", token: "..." } })
// Without a valid token the connection is rejected, otherwise anyone could
// listen to all the orders of the restaurant.
const authenticate = async (socket, next) => {
  try {
    const { type, token } = socket.handshake.auth || {};
    if (!token) return next(new Error("Authentication required"));

    if (type === "admin") {
      const decoded = verifyToken(token);
      const admin = await Admin.findById(decoded.id);
      if (!admin || !admin.isActive) return next(new Error("Invalid admin account"));
      // Same rule as the HTTP check: a token from before a password change is no longer valid
      if (admin.passwordChangedAt && decoded.iat * 1000 < admin.passwordChangedAt.getTime() - 1000) {
        return next(new Error("Password changed, please login again"));
      }

      socket.data.kind = "admin";
      socket.data.adminId = String(admin._id);
      socket.data.iat = decoded.iat;
      return next();
    }

    if (type === "customer") {
      const decoded = verifyCustomerToken(token);
      const session = await Session.findById(decoded.sid);
      const isMember = session && session.customers.some((customer) => customer.phone === decoded.phone);
      if (!isMember) return next(new Error("Table session not found"));

      socket.data.kind = "customer";
      socket.data.sessionId = String(session._id);
      return next();
    }

    next(new Error("Unknown connection type"));
  } catch {
    next(new Error("Invalid or expired token"));
  }
};

// Call this once from server.js
export const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: { origin: env.clientOrigins, credentials: true },
  });

  io.use(authenticate);

  io.on("connection", (socket) => {
    // Put the connection in the right room
    if (socket.data.kind === "admin") {
      socket.join(ADMIN_ROOM);
    } else {
      socket.join(sessionRoom(socket.data.sessionId));
    }
  });

  return io;
};

// ---------- Helpers used by controllers ----------
// If the socket server is not running (for example in tests), these do nothing,
// so the normal API keeps working either way.

// Send an event to all admin dashboards, e.g. emitToAdmins("order:new", order)
export const emitToAdmins = (event, payload) => {
  if (io) io.to(ADMIN_ROOM).emit(event, payload);
};

// Send an event to the customers of ONE table session
export const emitToSession = (sessionId, event, payload) => {
  if (io) io.to(sessionRoom(sessionId)).emit(event, payload);
};

// Disconnects every phone of a finished table (paid or closed) a few seconds AFTER the last
// event was sent, so the phones still receive "session:paid" / "closed" first.
export const disconnectSessionLater = (sessionId, delayMs = 5000) => {
  if (!io) return;
  const timer = setTimeout(() => io?.in(sessionRoom(sessionId)).disconnectSockets(true), delayMs);
  timer.unref();
};

// Used by the graceful shutdown: closes all websockets (and the HTTP server under them)
export const closeSocket = () =>
  new Promise((resolve) => {
    if (!io) return resolve();
    io.close(() => resolve());
  });

// Disconnects the live dashboard connections of one admin.
// Used when an account is disabled (all sockets) or its password changes (sockets with older tokens).
export const disconnectAdmin = async (adminId, { onlyTokensBefore = null } = {}) => {
  if (!io) return;
  const sockets = await io.in(ADMIN_ROOM).fetchSockets();
  for (const socket of sockets) {
    if (socket.data.adminId !== String(adminId)) continue;
    if (onlyTokensBefore !== null && socket.data.iat * 1000 >= onlyTokensBefore) continue;
    socket.disconnect(true);
  }
};
