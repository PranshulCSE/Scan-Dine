// The guest's cart. It is saved in localStorage so a refresh does not empty it.
// The cart belongs to ONE table session: when a new session starts (e.g. next visit),
// the old cart is thrown away.
//
//   const { lines, totalQty, subtotal, addItem, setQty, setNote, clear, getQty } = useCart();
//
// NOTE: the price kept here is only for display. When the order is placed, the server
// reads the real prices from the database.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSession } from "@/context/SessionContext";

const CART_KEY = "scandine_cart";
const MAX_QTY = 20; // same limit as the backend allows per item

const loadCart = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY));
    if (saved && Array.isArray(saved.lines)) return saved;
  } catch {
    /* ignore broken or blocked storage */
  }
  return { sessionId: null, lines: [] };
};

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { session } = useSession();
  const [cart, setCart] = useState(loadCart);

  // Save on every change
  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      /* ignore */
    }
  }, [cart]);

  // A different table session means a fresh cart
  const sessionId = session?.id;
  useEffect(() => {
    if (sessionId && cart.sessionId !== sessionId) {
      setCart({ sessionId, lines: [] });
    }
  }, [sessionId, cart.sessionId]);

  // Add one more of a menu item (creates the line if it is not in the cart yet)
  const addItem = useCallback((item) => {
    setCart((prev) => {
      const existing = prev.lines.find((line) => line.id === item._id);
      const lines = existing
        ? prev.lines.map((line) => (line.id === item._id ? { ...line, qty: Math.min(line.qty + 1, MAX_QTY) } : line))
        : [...prev.lines, { id: item._id, name: item.name, price: item.price, isVeg: item.isVeg, qty: 1, note: "" }];
      return { ...prev, lines };
    });
  }, []);

  // Set an exact quantity. 0 (or less) removes the line.
  const setQty = useCallback((id, qty) => {
    setCart((prev) => ({
      ...prev,
      lines:
        qty <= 0
          ? prev.lines.filter((line) => line.id !== id)
          : prev.lines.map((line) => (line.id === id ? { ...line, qty: Math.min(qty, MAX_QTY) } : line)),
    }));
  }, []);

  const setNote = useCallback((id, note) => {
    setCart((prev) => ({
      ...prev,
      lines: prev.lines.map((line) => (line.id === id ? { ...line, note } : line)),
    }));
  }, []);

  const clear = useCallback(() => setCart((prev) => ({ ...prev, lines: [] })), []);

  const value = useMemo(() => {
    const lines = cart.lines;
    return {
      lines,
      totalQty: lines.reduce((sum, line) => sum + line.qty, 0),
      subtotal: lines.reduce((sum, line) => sum + line.price * line.qty, 0),
      getQty: (id) => lines.find((line) => line.id === id)?.qty || 0,
      addItem,
      setQty,
      setNote,
      clear,
    };
  }, [cart.lines, addItem, setQty, setNote, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>");
  return context;
};
