// Admin APIs to manage restaurant tables and their QR codes.

import crypto from "crypto";
import PDFDocument from "pdfkit";
import { toPdfText } from "../utils/billPdf.js";

import { Table } from "../models/Table.js";
import { Settings } from "../models/Settings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";
import { buildTableUrl, makeQrPng, makeQrDataUrl } from "../utils/qr.js";

// GET /api/admin/tables
// All tables in order, with their current status (free / occupied / bill_requested).
export const getTables = asyncHandler(async (req, res) => {
  const tables = await Table.find().sort({ tableNumber: 1 });
  sendResponse(res, 200, tables);
});

// POST /api/admin/tables
export const createTable = asyncHandler(async (req, res) => {
  // If this table number already exists, the error handler sends a 409
  const table = await Table.create({ tableNumber: req.body.tableNumber });
  sendResponse(res, 201, table, "Table created");
});

// DELETE /api/admin/tables/:id
export const deleteTable = asyncHandler(async (req, res) => {
  const table = await Table.findById(req.params.id);
  if (!table) throw new ApiError(404, "Table not found");

  // Atomic: the table is deleted ONLY if it is still free and has no session. A guest who claims it
  // at the same moment makes this match nothing, so a live session never points to a deleted table.
  const deleted = await Table.findOneAndDelete({ _id: req.params.id, status: "free", currentSession: null });
  if (!deleted) throw new ApiError(400, "This table is in use right now. Close its session first.");

  sendResponse(res, 200, null, "Table deleted");
});

// GET /api/admin/tables/:id/qr
// Default: returns JSON with the link and a QR image (data URL) for the admin screen.
// With ?format=png: downloads the QR as a PNG file for printing.
export const getTableQr = asyncHandler(async (req, res) => {
  const table = await Table.findById(req.params.id);
  if (!table) throw new ApiError(404, "Table not found");

  const url = buildTableUrl(table.qrToken);

  if (req.query.format === "png") {
    const png = await makeQrPng(url);
    res.set({
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="table-${table.tableNumber}-qr.png"`,
    });
    return res.send(png);
  }

  const qrDataUrl = await makeQrDataUrl(url);
  sendResponse(res, 200, { tableNumber: table.tableNumber, url, qrDataUrl });
});

// GET /api/admin/tables/qr/download-all
// One PDF with one page per table (restaurant name, table number, QR code).
// The owner prints it and places each page on the matching table.
export const downloadAllQrPdf = asyncHandler(async (req, res) => {
  const tables = await Table.find({ isActive: true }).sort({ tableNumber: 1 });
  if (tables.length === 0) throw new ApiError(400, "Add at least one table first");

  const settings = await Settings.getSettings();

  // Make all QR images BEFORE we start sending the PDF,
  // so if something fails we can still send a normal error response.
  const qrImages = await Promise.all(tables.map((table) => makeQrPng(buildTableUrl(table.qrToken))));

  const pageWidth = 595; // A4 width in PDF points
  const margin = 50;
  const contentWidth = pageWidth - margin * 2;
  const qrSize = 300;

  const doc = new PDFDocument({ size: "A4", margin });

  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="scandine-table-qr-codes.pdf"',
  });
  doc.on("error", (error) => {
    console.error("[qr pdf] PDF failed:", error.message);
    res.destroy(error);
  });
  doc.pipe(res); // send the PDF to the browser while it is being built

  tables.forEach((table, index) => {
    if (index > 0) doc.addPage();

    doc.font("Helvetica-Bold").fontSize(26).fillColor("#111111");
    // A very long name is cut so it cannot run into the table number below
    doc.text(toPdfText(settings.restaurantName).slice(0, 60), margin, 90, { width: contentWidth, align: "center" });

    doc.font("Helvetica-Bold").fontSize(64).fillColor("#c2410c");
    // Placed under the restaurant name (it may wrap to two lines), never on top of it
    doc.text(`Table ${table.tableNumber}`, margin, Math.max(150, doc.y + 12), { width: contentWidth, align: "center" });

    const qrY = Math.max(260, doc.y + 20);
    doc.image(qrImages[index], (pageWidth - qrSize) / 2, qrY, { width: qrSize });

    doc.font("Helvetica").fontSize(18).fillColor("#111111");
    doc.text("Scan to view the menu and order", margin, Math.min(720, qrY + qrSize + 30), { width: contentWidth, align: "center" });

    doc.fontSize(10).fillColor("#888888");
    doc.text("Powered by ScanDine", margin, 760, { width: contentWidth, align: "center" });
  });

  doc.end();
});

// POST /api/admin/tables/:id/regenerate-qr
// Creates a new secret token, so the OLD printed QR code stops working.
// Useful if someone copied the QR or the QR sticker was misused.
// (People already sitting at the table keep working, because they already have a session.)
export const regenerateQr = asyncHandler(async (req, res) => {
  const table = await Table.findByIdAndUpdate(
    req.params.id,
    { qrToken: crypto.randomBytes(8).toString("hex") },
    { new: true }
  );
  if (!table) throw new ApiError(404, "Table not found");

  sendResponse(res, 200, table, "New QR code generated. Please print and replace the old one.");
});
