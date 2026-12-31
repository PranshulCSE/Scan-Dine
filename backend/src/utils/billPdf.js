// Builds the e-bill (invoice) PDF of a PAID table session.
//
// Two steps, kept separate so each is easy to read and test:
//   1. buildBillData()  -> collects everything that goes on the bill (plain object)
//   2. renderBillPdf()  -> draws that object into a PDF with pdfkit

import PDFDocument from "pdfkit";

import { Order } from "../models/Order.js";
import { Payment } from "../models/Payment.js";
import { Settings } from "../models/Settings.js";
import { Table } from "../models/Table.js";
import { round2 } from "./money.js";

// The standard PDF font (Helvetica) can only draw Latin letters. Characters from other
// scripts (like Hindi) would come out as garbage, so we replace them with "?".
// The ₹ sign is not in Helvetica either, so the bill uses "Rs.".
export const toPdfText = (text) =>
  String(text ?? "").replace(/[^\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, "?");

// Cuts a long text so it cannot run into the amount on the same line
const shorten = (text, max = 28) => (String(text).length > max ? `${String(text).slice(0, max - 3)}...` : String(text));

const money = (amount) => `Rs. ${Number(amount).toFixed(2)}`;

// ---------- Step 1: collect the data ----------

export const buildBillData = async (session) => {
  const [settings, table, orders, counterPayment] = await Promise.all([
    Settings.getSettings(),
    Table.findById(session.table).select("tableNumber"),
    Order.find({ _id: { $in: session.orders } }).sort({ createdAt: 1 }).lean(),
    // How the money was taken at the counter: cash, upi or card
    Payment.findOne({ session: session._id, status: "success", mode: { $in: ["cash", "upi", "card"] } }).select("mode").lean(),
  ]);

  // Merge the same dish (same name AND same price) from different orders into one line.
  // Cancelled orders are not on the bill.
  const lines = new Map();
  for (const order of orders.filter((o) => o.status !== "cancelled")) {
    for (const item of order.items) {
      const key = `${item.name}|${item.price}`;
      const line = lines.get(key) || { name: item.name, price: item.price, qty: 0 };
      line.qty += item.qty;
      lines.set(key, line);
    }
  }

  const items = [...lines.values()].map((line) => ({ ...line, amount: round2(line.price * line.qty) }));
  const bill = session.billSnapshot;

  // Indian restaurant bills show GST as two equal halves: CGST + SGST
  const cgst = round2(bill.gstAmount / 2);
  const sgst = round2(bill.gstAmount - cgst);

  return {
    restaurant: {
      name: settings.restaurantName,
      address: settings.address,
      phone: settings.phone,
      gstin: settings.gstin,
    },
    billNumber: session.billNumber,
    tableNumber: table ? table.tableNumber : null,
    guests: session.customers.map((customer) => customer.name),
    paidAt: session.paidAt,
    paymentMode: session.paymentMode,
    counterMode: counterPayment ? counterPayment.mode : null,
    items,
    bill,
    couponCode: session.couponCode,
    cgst,
    sgst,
  };
};

// ---------- Step 2: draw the PDF ----------

const COLOR = { text: "#1a1a1a", muted: "#6b6b6b", line: "#d9d9d9", accent: "#c2410c" };

const formatDateTime = (date) =>
  new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

export const renderBillPdf = (doc, data) => {
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;

  // Column positions of the items table
  const col = { name: left, qty: left + width * 0.55, rate: left + width * 0.68, amount: left + width * 0.82 };
  const colWidth = { name: width * 0.52, qty: width * 0.11, rate: width * 0.13, amount: width * 0.18 };

  const rule = () => {
    doc.moveTo(left, doc.y).lineTo(right, doc.y).strokeColor(COLOR.line).lineWidth(0.7).stroke();
    doc.moveDown(0.5);
  };

  // A label on the left and an amount on the right, on the same line
  const totalRow = (label, value, { bold = false, size = 10, color = COLOR.text } = {}) => {
    const y = doc.y;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(color);
    doc.text(toPdfText(shorten(label)), left, y, { width: width * 0.6, lineBreak: false });
    doc.text(value, left + width * 0.6, y, { width: width * 0.4, align: "right" });
    doc.moveDown(0.35);
  };

  // ----- Header: restaurant details -----
  doc.font("Helvetica-Bold").fontSize(18).fillColor(COLOR.text);
  doc.text(toPdfText(data.restaurant.name), left, doc.y, { width, align: "center" });

  doc.font("Helvetica").fontSize(9).fillColor(COLOR.muted);
  if (data.restaurant.address) doc.text(toPdfText(data.restaurant.address), { width, align: "center" });
  if (data.restaurant.phone) doc.text(`Phone: ${toPdfText(data.restaurant.phone)}`, { width, align: "center" });
  if (data.restaurant.gstin) doc.text(`GSTIN: ${toPdfText(data.restaurant.gstin)}`, { width, align: "center" });

  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(COLOR.accent).text("TAX INVOICE", { width, align: "center" });
  doc.moveDown(0.6);
  rule();

  // ----- Bill details -----
  const detail = (label, value) => {
    const y = doc.y;
    doc.font("Helvetica").fontSize(9).fillColor(COLOR.muted).text(label, left, y, { width: width * 0.3, lineBreak: false });
    doc.font("Helvetica").fontSize(9).fillColor(COLOR.text).text(toPdfText(value), left + width * 0.3, y, { width: width * 0.7 });
    doc.moveDown(0.25); // a little breathing space between the rows
  };
  detail("Bill no.", data.billNumber || "-");
  detail("Date", data.paidAt ? formatDateTime(data.paidAt) : "-");
  detail("Table", data.tableNumber ?? "-");
  detail("Guest(s)", data.guests.join(", "));
  doc.moveDown(0.5);
  rule();

  // ----- Items table -----
  const header = () => {
    const y = doc.y;
    doc.font("Helvetica-Bold").fontSize(9).fillColor(COLOR.muted);
    doc.text("ITEM", col.name, y, { width: colWidth.name, lineBreak: false });
    doc.text("QTY", col.qty, y, { width: colWidth.qty, align: "right", lineBreak: false });
    doc.text("RATE", col.rate, y, { width: colWidth.rate, align: "right", lineBreak: false });
    doc.text("AMOUNT", col.amount, y, { width: colWidth.amount, align: "right" });
    doc.moveDown(0.3);
    rule();
  };
  header();

  // Room for the totals is reserved only on the page where the item list ends (see below),
  // so the other pages are not left blank at the bottom
  const bottomLimit = doc.page.height - doc.page.margins.bottom - 60;
  for (const item of data.items) {
    // Measure the row first: a long dish name wraps onto several lines. If the row does not fit
    // on this page, start a new page BEFORE drawing, so name and amounts stay on the same line.
    doc.font("Helvetica").fontSize(10);
    const rowHeight = doc.heightOfString(toPdfText(item.name), { width: colWidth.name });
    if (doc.y > bottomLimit || doc.y + rowHeight > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      header();
    }
    const y = doc.y;
    doc.fillColor(COLOR.text);
    doc.text(toPdfText(item.name), col.name, y, { width: colWidth.name });
    const rowBottom = doc.y; // the name may wrap onto 2 lines
    doc.text(String(item.qty), col.qty, y, { width: colWidth.qty, align: "right" });
    doc.text(item.price.toFixed(2), col.rate, y, { width: colWidth.rate, align: "right" });
    doc.text(item.amount.toFixed(2), col.amount, y, { width: colWidth.amount, align: "right" });
    doc.y = rowBottom + 3;
  }

  doc.moveDown(0.3);
  rule();

  // ----- Totals -----
  if (doc.y > doc.page.height - doc.page.margins.bottom - 170) doc.addPage();

  const { bill } = data;
  totalRow("Subtotal", money(bill.subtotal));
  if (bill.discount > 0) {
    totalRow(data.couponCode ? `Discount (${data.couponCode})` : "Discount", `- ${money(bill.discount)}`, { color: "#15803d" });
  }
  if (bill.gstPercent > 0) {
    const half = bill.gstPercent / 2;
    const note = bill.gstIncluded ? " (included)" : "";
    totalRow(`CGST @ ${half}%${note}`, money(data.cgst));
    totalRow(`SGST @ ${half}%${note}`, money(data.sgst));
  }
  doc.moveDown(0.2);
  rule();
  totalRow("TOTAL", money(bill.total), { bold: true, size: 13 });

  doc.moveDown(0.5);
  const COUNTER_LABELS = { cash: "Cash at counter", upi: "UPI at counter", card: "Card at counter" };
  const modeText = data.paymentMode === "razorpay" ? "Online (Razorpay)" : COUNTER_LABELS[data.counterMode] || "Paid at counter";
  doc.font("Helvetica").fontSize(9).fillColor(COLOR.muted).text(`Payment: ${modeText}`, left, doc.y, { width, align: "right" });

  // ----- Footer -----
  doc.moveDown(2);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(COLOR.text).text("Thank you! Visit again.", { width, align: "center" });
  doc.moveDown(0.5);
  doc.font("Helvetica").fontSize(8).fillColor(COLOR.muted).text("This is a computer generated bill.", { width, align: "center" });
};

// Creates the PDF document (A5 size, like a printed bill)
export const createBillDocument = () => new PDFDocument({ size: "A5", margin: 36, info: { Title: "ScanDine Bill" } });
