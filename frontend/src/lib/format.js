// Small helpers to show money and dates the Indian way.

// 1234.5 -> "₹1,234.50"  (whole numbers show without decimals: ₹250)
export const formatPrice = (amount) => {
  const n = Number(amount) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
};

// "2026-12-22T13:45:00Z" -> "22 Dec, 7:15 pm" (shown in the user's own timezone)
export const formatDateTime = (value) => {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};
