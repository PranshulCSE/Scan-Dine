// Helpers to build the table link and turn it into a QR code image.

import QRCode from "qrcode";
import { env } from "../config/env.js";

// The link stored inside the QR code. Example: https://scandine.com/t/a8f3k29x1b2c3d4e
// NOTE: in production, set CLIENT_URL in .env to your real website address,
// otherwise the printed QR codes will point to localhost.
export const buildTableUrl = (qrToken) => {
  const baseUrl = env.clientUrl.replace(/\/$/, ""); // remove a trailing "/"
  return `${baseUrl}/t/${qrToken}`;
};

// High quality PNG (as a Buffer) - used for downloading and printing
export const makeQrPng = (url) => {
  return QRCode.toBuffer(url, { type: "png", width: 600, margin: 2, errorCorrectionLevel: "M" });
};

// Small image as a "data URL" string - the frontend can show it directly in <img src="...">
export const makeQrDataUrl = (url) => {
  return QRCode.toDataURL(url, { width: 400, margin: 2, errorCorrectionLevel: "M" });
};
