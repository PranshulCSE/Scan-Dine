// Small money helpers.

// Rounds to 2 decimal places. JavaScript can give results like 0.1 + 0.2 = 0.30000000000000004,
// so we round every amount we calculate or store.
//
// Number.EPSILON is too small to help for numbers above 2 (round2(35.855) gave 35.85).
// Writing the number with 8 decimals first removes the tiny binary error, then we round.
export const round2 = (amount) => {
  const number = Number(amount);
  if (!Number.isFinite(number)) return 0;
  // Numbers this big are already whole numbers in JavaScript; ".toFixed(8)e2" would turn into NaN -> 0
  if (Math.abs(number) >= 1e15) return number;
  return (Math.round(Number(`${Math.abs(number).toFixed(8)}e2`)) / 100 * Math.sign(number || 1)) || 0; // "|| 0" turns -0 into 0
};
