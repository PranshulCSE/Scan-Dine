// The cart screen. "Place order" sends the items to the kitchen.
// A guest can place several orders during one visit; the bill is requested later.

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ShoppingBag, Trash2, AlertTriangle } from "lucide-react";

import { api, getErrorMessage } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { useCart } from "@/context/CartContext";
import { useSession } from "@/context/SessionContext";
import { useMenu } from "@/hooks/useMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import VegMark from "@/components/VegMark";
import QtyStepper from "@/components/QtyStepper";

export default function Cart() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session, refetch: refetchSession } = useSession();
  const { lines, subtotal, setQty, setNote, clear } = useCart();
  const { itemsById, isSuccess: menuLoaded, refetch: refetchMenu } = useMenu();
  const [placing, setPlacing] = useState(false);

  // One random id per "attempt". If the guest double-taps or the network retries,
  // the server sees the same id and does not create a second order.
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    requestId.current = crypto.randomUUID(); // cart changed = a different order
  }, [lines]);

  // Items that were removed from the menu or sold out after being added to the cart
  const unavailable = menuLoaded ? lines.filter((line) => !itemsById.get(line.id)?.isAvailable) : [];
  const billLocked = session?.status !== "active"; // bill already requested (or session over)

  const placeOrder = async () => {
    setPlacing(true);
    try {
      await api.post("/orders", {
        items: lines.map((line) => ({
          menuItemId: line.id,
          qty: line.qty,
          ...(line.note.trim() && { note: line.note.trim() }),
        })),
        clientRequestId: requestId.current,
      });

      clear();
      await refetchSession(); // so "My table" shows the new order
      queryClient.invalidateQueries({ queryKey: ["session"] });
      toast.success("Order placed! The kitchen has been notified.");
      navigate("/my-table", { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
      refetchMenu(); // the usual cause is a sold-out item, so refresh availability
      refetchSession();
    } finally {
      setPlacing(false);
    }
  };

  if (!session) return null;

  return (
    <div className="mx-auto min-h-screen max-w-md pb-32">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <Button asChild variant="ghost" size="icon" aria-label="Back to menu">
          <Link to="/menu">
            <ArrowLeft />
          </Link>
        </Button>
        <div>
          <h1 className="text-lg font-bold leading-tight">Your cart</h1>
          <p className="text-xs text-muted-foreground">Table {session.tableNumber}</p>
        </div>
      </header>

      {lines.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-24 text-center">
          <ShoppingBag className="h-12 w-12 text-muted-foreground/50" />
          <p className="font-medium">Your cart is empty</p>
          <Button asChild>
            <Link to="/menu">Browse menu</Link>
          </Button>
        </div>
      ) : (
        <main className="space-y-4 px-4 pt-4">
          {billLocked && (
            <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                The bill has been requested, so new orders are paused. Cancel the bill request from{" "}
                <Link to="/my-table" className="font-semibold underline">
                  My table
                </Link>{" "}
                if you want to order more.
              </p>
            </div>
          )}

          {unavailable.length > 0 && (
            <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {unavailable.map((line) => line.name).join(", ")} {unavailable.length === 1 ? "is" : "are"} not
                available right now. Please remove {unavailable.length === 1 ? "it" : "them"} to continue.
              </p>
            </div>
          )}

          <Card>
            <CardContent className="divide-y p-0">
              {lines.map((line) => {
                const gone = unavailable.some((u) => u.id === line.id);
                // Show today's price if the menu changed since the item was added
                const price = itemsById.get(line.id)?.price ?? line.price;
                return (
                  <div key={line.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2">
                        <VegMark isVeg={line.isVeg} className="mt-1" />
                        <div className="min-w-0">
                          <p className={gone ? "font-semibold text-destructive line-through" : "font-semibold"}>
                            {line.name}
                          </p>
                          <p className="text-sm text-muted-foreground">{formatPrice(price)} each</p>
                        </div>
                      </div>
                      <p className="font-semibold">{formatPrice(price * line.qty)}</p>
                    </div>

                    <div className="flex items-center gap-3">
                      <Input
                        placeholder="Add a note (optional)"
                        maxLength={100}
                        value={line.note}
                        onChange={(event) => setNote(line.id, event.target.value)}
                        className="h-9 flex-1 text-sm"
                      />
                      <QtyStepper qty={line.qty} onChange={(next) => setQty(line.id, next)} />
                      <button
                        type="button"
                        aria-label={`Remove ${line.name}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setQty(line.id, 0)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <p className="px-1 text-xs text-muted-foreground">
            Taxes and any coupon are added to your final bill. You pay after your meal.
          </p>
        </main>
      )}

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background p-3">
          <div className="mx-auto flex max-w-md items-center gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Subtotal</p>
              <p className="text-lg font-bold">
                {formatPrice(lines.reduce((sum, l) => sum + (itemsById.get(l.id)?.price ?? l.price) * l.qty, 0))}
              </p>
            </div>
            <Button
              size="lg"
              className="flex-1"
              loading={placing}
              disabled={billLocked || unavailable.length > 0}
              onClick={placeOrder}
            >
              Place order
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
