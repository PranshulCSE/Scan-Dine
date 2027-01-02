// Small form checks. They mirror the backend rules so the guest sees errors instantly,
// but the backend still validates everything again (never trust the browser alone).

// "98765 43210", "+91 98765 43210", "098765 43210" -> "9876543210"
export const cleanPhone = (value) => {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
};

export const isValidPhone = (value) => /^[6-9]\d{9}$/.test(cleanPhone(value));

// Returns an object of error messages, empty when the form is fine
export const validateJoinForm = ({ name, phone }) => {
  const errors = {};
  const trimmed = (name || "").trim();
  if (trimmed.length < 2) errors.name = "Please enter your name";
  else if (trimmed.length > 50) errors.name = "Name is too long";
  if (!isValidPhone(phone)) errors.phone = "Enter a valid 10-digit mobile number";
  return errors;
};
