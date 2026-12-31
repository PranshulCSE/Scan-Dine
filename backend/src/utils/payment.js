// Everything that happens when a bill gets PAID, in one place.
// Both payment ways (counter and Razorpay) end by calling settleSession().

import { Coupon } from "../models/Coupon.js";
import { CouponUsage } from "../models/CouponUsage.js";
import { Counter } from "../models/Counter.js";
import { Payment } from "../models/Payment.js";
import { Session } from "../models/Session.js";
import { Settings } from "../models/Settings.js";
import { Table } from "../models/Table.js";
import { disconnectSessionLater, emitToAdmins, emitToSession } from "../socket/index.js";

// Next bill number like "SD-000125". The prefix comes from the admin settings.
const allocateBillNumber = async () => {
  const counter = await Counter.findOneAndUpdate({ _id: "bill" }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  const settings = await Settings.getSettings();
  return `${settings.billPrefix}${String(counter.seq).padStart(6, "0")}`;
};

// Makes sure a paid session has a bill number. Safe to call many times.
// "billNumber: null" in the filter means only ONE caller can ever set it.
export const ensureBillNumber = async (session) => {
  if (session.billNumber) return session;

  const billNumber = await allocateBillNumber();
  const updated = await Session.findOneAndUpdate({ _id: session._id, billNumber: null }, { billNumber }, { new: true });
  return updated || (await Session.findById(session._id));
};

// Runs one "after payment" step. If it fails we only log it, because the money is
// already received and the session is already marked as paid. One failed
// side-step must never undo or block that.
const safely = async (label, step) => {
  try {
    await step();
  } catch (error) {
    console.error(`[payment] ${label} failed:`, error.message);
    // The admin must see it: the money is in, but a record or a step is missing
    emitToAdmins("payment:alert", { label, message: error.message });
  }
};

// Marks a bill as paid.
//
//   mode        "cash" | "upi" | "card" | "razorpay"
//   payment     an existing Payment document (Razorpay). For counter payments we create one.
//   receivedBy  the admin who took the money (counter only)
//
// Returns { claimed: false } if the bill was NOT payable (already paid, cancelled, ...).
// The first line is the most important one: it is an atomic "claim".
// If a webhook, the customer's phone and a staff member all try at once,
// MongoDB lets exactly ONE of them win, so a bill is never paid twice.
export const settleSession = async ({ session, mode, payment = null, receivedBy = null }) => {
  const claimed = await Session.findOneAndUpdate(
    // billVersion: the claim fails if the bill was changed after the caller checked its total
    { _id: session._id, status: "bill_requested", paymentStatus: "unpaid", billVersion: session.billVersion ?? 0 },
    {
      status: "paid",
      paymentStatus: "paid",
      paymentMode: mode === "razorpay" ? "razorpay" : "counter",
      paidAt: new Date(),
    },
    { new: true }
  );
  if (!claimed) return { claimed: false };

  // Counter payments: write the payment record now (Razorpay already has one)
  if (!payment) {
    await safely("save payment record", async () => {
      await Payment.create({
        session: claimed._id,
        mode,
        amount: claimed.billSnapshot.total,
        status: "success",
        receivedBy,
      });
    });
  }

  let paidSession = claimed;
  await safely("bill number", async () => {
    paidSession = await ensureBillNumber(claimed);
  });

  // The coupon is "used" only now, when the bill is really paid
  if (paidSession.couponCode) {
    await safely("coupon usage", async () => {
      // The counter goes up only while the coupon still has uses left (atomic, one query),
      // so many payments at the same moment cannot push usedCount past the limit.
      const code = paidSession.couponCode;
      let coupon = await Coupon.findOneAndUpdate(
        { code, $or: [{ usageLimit: null }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }] },
        { $inc: { usedCount: 1 } }
      );

      if (!coupon) {
        // Someone else used the last use after this bill was frozen. The guest already pays the
        // discounted price, so the payment stands. We do not count it above the limit,
        // we tell the staff instead.
        coupon = await Coupon.findOne({ code });
        if (coupon) {
          console.warn(`[payment] coupon ${code} was used above its limit`);
          emitToAdmins("coupon:limitExceeded", { code, sessionId: paidSession._id });
        }
      }

      if (coupon) {
        await CouponUsage.create({
          coupon: coupon._id,
          phone: paidSession.couponPhone,
          session: paidSession._id,
          discountGiven: paidSession.billSnapshot.discount,
        });

        // perUserLimit: two tables of the same phone can pay at the same moment. We count again
        // after saving and alert the staff if the limit was passed (the guest already paid).
        const timesUsed = await CouponUsage.countDocuments({ coupon: coupon._id, phone: paidSession.couponPhone });
        if (timesUsed > coupon.perUserLimit) {
          console.warn(`[payment] coupon ${code} passed the per-user limit for one phone`);
          emitToAdmins("coupon:limitExceeded", { code, sessionId: paidSession._id, reason: "perUser" });
        }
      }
    });
  }

  // Free the table for the next guests (only if it still points to THIS session)
  let tableNumber = null;
  await safely("free table", async () => {
    const table = await Table.findOneAndUpdate(
      { _id: paidSession.table, currentSession: paidSession._id },
      { status: "free", currentSession: null },
      { new: true }
    );
    if (table) {
      tableNumber = table.tableNumber;
      emitToAdmins("table:statusChanged", { tableId: table._id, tableNumber, status: "free" });
    } else {
      const sameTable = await Table.findById(paidSession.table).select("tableNumber");
      tableNumber = sameTable ? sameTable.tableNumber : null;
    }
  });

  const info = {
    sessionId: paidSession._id,
    tableNumber,
    billNumber: paidSession.billNumber,
    total: paidSession.billSnapshot.total,
    paymentMode: paidSession.paymentMode,
    method: mode,
  };
  emitToSession(paidSession._id, "session:paid", info);
  emitToAdmins("session:paid", info);
  disconnectSessionLater(paidSession._id); // the table is finished: no need to keep the phones connected

  return { claimed: true, session: paidSession };
};
