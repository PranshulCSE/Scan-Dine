// Small money helpers.

// Rounds to 2 decimal places. JavaScript can give results like 0.1 + 0.2 = 0.30000000000000004,
// so we round every amount we calculate or store.
export const round2 = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;