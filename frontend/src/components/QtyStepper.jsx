// "- 2 +" control used on menu cards and in the cart.
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export default function QtyStepper({ qty, onChange, className }) {
  return (
    <div
      className={cn(
        "inline-flex h-9 items-center rounded-lg border border-primary bg-card text-primary shadow-sm",
        className
      )}
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        className="flex h-full w-9 items-center justify-center rounded-l-lg hover:bg-primary/10"
        onClick={() => onChange(qty - 1)}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-6 text-center text-sm font-bold">{qty}</span>
      <button
        type="button"
        aria-label="Increase quantity"
        className="flex h-full w-9 items-center justify-center rounded-r-lg hover:bg-primary/10"
        onClick={() => onChange(qty + 1)}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
