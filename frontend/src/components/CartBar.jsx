// Floating bar at the bottom of the menu: "2 items | Rs.450   View cart".
import { Link } from "react-router-dom";
import { ShoppingBag, ChevronRight } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { formatPrice } from "@/lib/format";

export default function CartBar() {
  const { totalQty, subtotal } = useCart();
  if (totalQty === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 p-3">
      <Link
        to="/cart"
        className="mx-auto flex max-w-md items-center justify-between rounded-xl bg-primary px-4 py-3.5 text-primary-foreground shadow-lg active:scale-[0.99]"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ShoppingBag className="h-5 w-5" />
          {totalQty} {totalQty === 1 ? "item" : "items"} | {formatPrice(subtotal)}
        </span>
        <span className="flex items-center text-sm font-bold">
          View cart <ChevronRight className="h-4 w-4" />
        </span>
      </Link>
    </div>
  );
}
