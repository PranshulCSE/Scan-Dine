// One dish on the menu: details on the left, photo + ADD button on the right.
import { Clock, Flame, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/format";
import { useCart } from "@/context/CartContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import VegMark from "@/components/VegMark";
import QtyStepper from "@/components/QtyStepper";

export default function MenuItemCard({ item }) {
  const { getQty, addItem, setQty } = useCart();
  const qty = getQty(item._id);
  const soldOut = !item.isAvailable;

  return (
    <article className={cn("flex gap-4 py-4", soldOut && "opacity-60")}>
      {/* Details */}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-2">
          <VegMark isVeg={item.isVeg} />
          {item.isBestseller && (
            <Badge variant="warning" className="gap-1 px-2 py-0 text-[11px]">
              <Flame className="h-3 w-3" /> Bestseller
            </Badge>
          )}
        </div>
        <h3 className="font-semibold leading-snug">{item.name}</h3>
        <p className="text-sm font-medium">{formatPrice(item.price)}</p>
        {item.description && <p className="line-clamp-2 text-sm text-muted-foreground">{item.description}</p>}
        {item.prepTime > 0 && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" /> ~{item.prepTime} min
          </p>
        )}
      </div>

      {/* Photo + button */}
      <div className="relative w-28 shrink-0 self-start">
        <div className="flex h-24 w-28 items-center justify-center overflow-hidden rounded-xl bg-muted">
          {item.image ? (
            <img
              src={item.image}
              alt={item.name}
              loading="lazy"
              className={cn("h-full w-full object-cover", soldOut && "grayscale")}
            />
          ) : (
            <UtensilsCrossed className="h-7 w-7 text-muted-foreground/50" />
          )}
        </div>

        <div className="absolute -bottom-3 left-1/2 -translate-x-1/2">
          {soldOut ? (
            <span className="whitespace-nowrap rounded-lg border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground shadow-sm">
              Sold out
            </span>
          ) : qty > 0 ? (
            <QtyStepper qty={qty} onChange={(next) => setQty(item._id, next)} />
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="h-9 border-primary px-6 font-bold text-primary shadow-sm"
              onClick={() => addItem(item)}
            >
              ADD
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
