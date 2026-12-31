// E-bill (PDF) download.
//   Customer:  GET /api/sessions/me/bill/pdf        (only AFTER payment)
//   Admin:     GET /api/admin/sessions/:id/bill/pdf (reprint for a paid bill)
// Add "?view=inline" to show the PDF in the browser instead of downloading it.

import { Session } from "../models/Session.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildBillData, createBillDocument, renderBillPdf } from "../utils/billPdf.js";
import { ensureBillNumber } from "../utils/payment.js";

// Sends the bill PDF of a paid session
const sendBillPdf = async (req, res, session) => {
  if (session.paymentStatus !== "paid") {
    throw new ApiError(403, "Your e-bill will be available after the payment is completed.");
  }

  // A paid session should always have a bill number. If saving it failed earlier, fix it now.
  session = await ensureBillNumber(session);

  // Collect ALL data first. If something fails here we can still send a normal JSON error,
  // which is not possible once the PDF has started streaming.
  const data = await buildBillData(session);

  const disposition = req.query.view === "inline" ? "inline" : "attachment";
  const safeName = String(session.billNumber || "bill").replace(/[^A-Za-z0-9_-]/g, "");

  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `${disposition}; filename="bill-${safeName}.pdf"`,
    "Cache-Control": "private, no-store", // a bill is personal, do not keep it in shared caches
  });

  const doc = createBillDocument();
  // If building the PDF fails half way, stop the response instead of leaving the browser waiting
  doc.on("error", (error) => {
    console.error("[ebill] PDF failed:", error.message);
    res.destroy(error);
  });
  doc.pipe(res);
  // Headers are already sent here, so the JSON error handler cannot be used any more: log and cut the stream
  try {
    renderBillPdf(doc, data);
    doc.end();
  } catch (error) {
    console.error("[ebill] could not draw the PDF:", error.message);
    res.destroy(error);
  }
};

// GET /api/sessions/me/bill/pdf
export const downloadMyBill = asyncHandler(async (req, res) => {
  await sendBillPdf(req, res, req.customerSession);
});

// GET /api/admin/sessions/:id/bill/pdf
export const downloadBillForAdmin = asyncHandler(async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) throw new ApiError(404, "Session not found");

  await sendBillPdf(req, res, session);
});
