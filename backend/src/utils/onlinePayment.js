// Called when Razorpay says "this payment succeeded".
// It can be called TWICE for the same payment: once by the customer's phone (verify API)
// and once by Razorpay's server (webhook). Both are safe, only the first one does the work.

import { Payment } from "../models/Payment.js";
import { Session } from "../models/Session.js";
import { Table } from "../models/Table.js";
import { emitToAdmins } from "../socket/index.js";
import { settleSession } from "./payment.js";

// Money was received but we cannot apply it to the bill automatically.
// We save a note and alert the staff, who refund or fix it by hand.
const flagForReview = async (payment, reason) => {
  await Payment.updateOne({ _id: payment._id }, { needsReview: true, note: reason });

  const session = await Session.findById(payment.session);
  const table = session ? await Table.findById(session.table).select("tableNumber") : null;
  emitToAdmins("payment:needsReview", {
    paymentId: payment._id,
    sessionId: payment.session,
    tableNumber: table ? table.tableNumber : null,
    amount: payment.amount,
    razorpayPaymentId: payment.razorpayPaymentId,
    reason,
  });
};

// Returns { outcome, session } where outcome is one of:
//   "paid"        this call marked the bill as paid
//   "already"     this exact payment was already processed earlier (safe repeat)
//   "needsReview" money received, but staff must check it
export const confirmOnlinePayment = async ({ payment, razorpayPaymentId, razorpaySignature = null, paidPaise = null }) => {
  // 1. Mark the payment record as successful, but only ONCE.
  //    "created" is a normal payment. "failed" is a payment we gave up on earlier (for example
  //    the bill changed) but the customer paid it anyway: the money is real, so we still record it.
  const before = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["created", "failed"] } },
    { status: "success", razorpayPaymentId, razorpaySignature },
    { new: false }
  );

  if (!before) {
    const current = await Payment.findById(payment._id);
    const session = await Session.findById(payment.session);

    // The same payment arriving twice (phone + webhook) is fine
    if (current?.razorpayPaymentId === razorpayPaymentId) return { outcome: "already", session };

    // A DIFFERENT payment was captured for an order we already settled (customer paid twice).
    // Never drop it silently: keep a record and tell the staff to refund it.
    try {
      const extra = await Payment.create({
        session: payment.session,
        mode: "razorpay",
        amount: paidPaise !== null ? paidPaise / 100 : payment.amount,
        status: "success",
        razorpayPaymentId,
        razorpaySignature,
        needsReview: true,
        note: "A second payment was received for the same bill. Please refund it.",
      });
      await flagForReview(extra, extra.note);
    } catch (error) {
      if (error?.code !== 11000) throw error; // 11000 = we already recorded this payment id
    }
    return { outcome: "needsReview", session };
  }

  const wasGivenUp = before.status === "failed";
  const marked = await Payment.findById(before._id);

  // 2. Can this money be applied to the bill?
  const session = await Session.findById(marked.session);
  if (!session) {
    await flagForReview(marked, "The table session for this payment no longer exists. Please check and refund if needed.");
    return { outcome: "needsReview", session: null };
  }

  const expectedPaise = Math.round(marked.amount * 100);
  const billPaise = Math.round(session.billSnapshot.total * 100);

  if (wasGivenUp) {
    await flagForReview(marked, "Paid on an older bill amount. The bill changed before this payment finished. Please refund or adjust.");
    return { outcome: "needsReview", session };
  }
  if (paidPaise !== null && paidPaise !== expectedPaise) {
    await flagForReview(marked, `Razorpay amount (${paidPaise / 100}) differs from the bill (${marked.amount})`);
    return { outcome: "needsReview", session };
  }
  if (session.status !== "bill_requested" || billPaise !== expectedPaise) {
    // e.g. the customer cancelled the bill and ordered more while the payment window was open
    await flagForReview(marked, "The bill changed or was closed while the online payment was in progress");
    return { outcome: "needsReview", session };
  }

  // 3. Mark the bill as paid (atomic, see settleSession)
  const result = await settleSession({ session, mode: "razorpay", payment: marked });
  if (!result.claimed) {
    // Staff marked the table paid at the counter at the very same moment
    await flagForReview(marked, "The bill was already paid another way. Please refund this online payment.");
    return { outcome: "needsReview", session: await Session.findById(marked.session) };
  }

  return { outcome: "paid", session: result.session };
};