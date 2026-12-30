// Date helpers for the reports. The restaurant works in Indian time (IST = UTC+5:30, no daylight
// saving), so "today" and "which day does this sale belong to" must be decided in IST,
// not in the server's own time zone.

import { ApiError } from "./ApiError.js";

const IST_OFFSET_MS = 330 * 60 * 1000; // 5 hours 30 minutes
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 92; // about 3 months, keeps the reports fast

// "2026-12-22" style date of a moment, as seen in India
export const istDay = (date) => new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

// Hour (0-23) of a moment, as seen in India
export const istHour = (date) => new Date(new Date(date).getTime() + IST_OFFSET_MS).getUTCHours();

const isRealDay = (text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  // "2026-02-31" is rejected because JavaScript would silently turn it into March
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
};

// Reads ?from=YYYY-MM-DD&to=YYYY-MM-DD from the request. Without them: today only.
// Returns the days as text, plus exact start and end moments for the database query.
export const parseDateRange = (query) => {
  const today = istDay(new Date());
  const from = query.from ? String(query.from) : today;
  const to = query.to ? String(query.to) : query.from ? String(query.from) : today;

  if (!isRealDay(from) || !isRealDay(to)) {
    throw new ApiError(400, "Dates must look like 2026-12-31 (year-month-day).");
  }
  if (from > to) throw new ApiError(400, "The 'from' date cannot be after the 'to' date.");

  const days = Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > MAX_RANGE_DAYS) throw new ApiError(400, `Please choose at most ${MAX_RANGE_DAYS} days at a time.`);

  return {
    from,
    to,
    days,
    start: new Date(`${from}T00:00:00.000+05:30`),
    end: new Date(`${to}T23:59:59.999+05:30`),
  };
};

// Every day between from and to (both included), so charts show zero-sales days too
export const listDays = (from, days) =>
  Array.from({ length: days }, (_, index) =>
    new Date(new Date(`${from}T00:00:00Z`).getTime() + index * DAY_MS).toISOString().slice(0, 10)
  );