// The green (veg) / red (non-veg) square mark used on every Indian menu.
import { cn } from "@/lib/utils";

export default function VegMark({ isVeg, className }) {
  const color = isVeg ? "border-green-600" : "border-red-600";
  const dot = isVeg ? "bg-green-600" : "bg-red-600";
  return (
    <span
      title={isVeg ? "Vegetarian" : "Non-vegetarian"}
      className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-2", color, className)}
    >
      <span className={cn("h-2 w-2 rounded-full", dot)} />
    </span>
  );
}
