// Customer APIs for the table session.
// A session starts when the first person at a table scans the QR code.
// Other people at the same table (family) join the SAME session from their own phones.

import { Table } from "../models/Table.js";
import { Session } from "../models/Session.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { signCustomerToken } from "../utils/customerToken.js";
import { getSessionView } from "../utils/sessionView.js";
import { emitToAdmins } from "../socket/index.js";

const MAX_GUESTS_PER_TABLE = 20;
const OPEN_STATUSES = ["active", "bill_requested"]; // sessions that people can still join

// Returns the running session of a table, or creates a new one.
//
// Two people may scan at the exact same moment. To make sure only ONE session
// is created, we use an atomic update: "set currentSession only if it is still empty".
// The database lets only one of the two requests win.
const findOrCreateOpenSession = async (tableId) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const table = await Table.findById(tableId);
    // The table may have been deleted or switched off while we were working
    if (!table || !table.isActive) {
      throw new ApiError(404, "This QR code is not valid. Please ask the staff for help.");
    }

    if (table.currentSession) {
      const existing = await Session.findById(table.currentSession);
      // A running session that nobody ever joined for over a minute is a leftover of a crash
      const isLeftover = existing && existing.customers.length === 0 && Date.now() - existing.createdAt.getTime() > 60 * 1000;
      if (existing && OPEN_STATUSES.includes(existing.status) && !isLeftover) {
        return existing; // someone is already sitting here, join them
      }
      if (isLeftover) {
        await Session.updateOne(
          { _id: existing._id, status: "active", customers: { $size: 0 } },
          { status: "closed", closedAt: new Date(), closeNote: "Abandoned: nobody joined" }
        );
      }

      // The old session is finished (paid/closed) but the table was not released.
      // Release it now, then try again to start a fresh session.
      await Table.updateOne(
        { _id: table._id, currentSession: table.currentSession },
        { currentSession: null, status: "free" }
      );
      continue;
    }

    // Table is free: create a session and try to claim the table
    const fresh = await Session.create({ table: table._id, customers: [] });
    const claimed = await Table.findOneAndUpdate(
      { _id: table._id, currentSession: null, isActive: true },
      { currentSession: fresh._id, status: "occupied" }
    );
    if (claimed) {
      // Turn the table "occupied" on the admin Tables screen without a refresh
      emitToAdmins("table:statusChanged", { tableId: table._id, tableNumber: table.tableNumber, status: "occupied" });
      return fresh;
    }

    // Someone else claimed the table a moment before us. Remove ours and retry,
    // the next loop will find THEIR session and join it.
    await Session.deleteOne({ _id: fresh._id });
  }

  throw new ApiError(503, "Could not start your table session. Please try again.");
};

// POST /api/sessions/start
// Body: { qrToken, name, phone }
// Returns a session token + the current state of the table.
export const startSession = asyncHandler(async (req, res) => {
  const { qrToken, name, phone } = req.body;

  const table = await Table.findOne({ qrToken });
  if (!table || !table.isActive) {
    throw new ApiError(404, "This QR code is not valid. Please ask the staff for help.");
  }

  let session = await findOrCreateOpenSession(table._id);
  let guestName = name;

  const alreadyJoined = session.customers.find((customer) => customer.phone === phone);

  if (alreadyJoined) {
    // Same person scanning again (page refresh, lost token). Do not add them twice.
    guestName = alreadyJoined.name;
  } else {
    // Add the new guest. The conditions make sure the session is still open,
    // this phone is not added twice, and the table is not over the guest limit.
    const joined = await Session.findOneAndUpdate(
      {
        _id: session._id,
        status: { $in: OPEN_STATUSES },
        "customers.phone": { $ne: phone },
        [`customers.${MAX_GUESTS_PER_TABLE - 1}`]: { $exists: false },
      },
      { $push: { customers: { name, phone, joinedAt: new Date() } } },
      { new: true }
    );

    if (joined) {
      session = joined;
    } else {
      // The update did not happen. Find out why, to show a useful message.
      const latest = await Session.findById(session._id);
      const isMemberNow = latest && latest.customers.some((customer) => customer.phone === phone);

      if (!isMemberNow) {
        if (latest && latest.customers.length >= MAX_GUESTS_PER_TABLE) {
          throw new ApiError(400, "This table already has the maximum number of guests.");
        }
        throw new ApiError(409, "Could not join the table right now. Please scan the QR code again.");
      }
      session = latest;
    }
  }

  const token = signCustomerToken({ sessionId: session._id, name: guestName, phone });
  const sessionView = await getSessionView(session);

  sendResponse(res, 200, { token, session: sessionView }, `Welcome, ${guestName}!`);
});

// GET /api/sessions/me
// The "My Table" screen: all orders, running total and bill status.
export const getMySession = asyncHandler(async (req, res) => {
  const sessionView = await getSessionView(req.customerSession);
  sendResponse(res, 200, sessionView);
});
