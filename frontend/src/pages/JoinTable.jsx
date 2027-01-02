// Screen shown after scanning the table QR  (/t/:qrToken).
// The guest enters name + phone and joins the table's session.
// Family members scan the same QR on their own phones and join the SAME session.

import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { QrCode, Users, UtensilsCrossed, AlertCircle } from "lucide-react";

import { api, getErrorMessage } from "@/lib/api";
import { getSavedGuest } from "@/lib/storage";
import { validateJoinForm, cleanPhone } from "@/lib/validators";
import { useSession } from "@/context/SessionContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";

export default function JoinTable() {
  const { qrToken } = useParams();
  const navigate = useNavigate();
  const { session, join } = useSession();

  // Which table is this QR for? (and is someone already sitting there?)
  const tableQuery = useQuery({
    queryKey: ["table", qrToken],
    queryFn: () => api.get(`/tables/${qrToken}`),
    retry: false,
  });
  const settingsQuery = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => api.get("/settings/public"),
  });

  const saved = getSavedGuest();
  const [form, setForm] = useState({ name: saved.name, phone: saved.phone });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const table = tableQuery.data;

  // Already joined THIS table and it is still running? Skip the form.
  useEffect(() => {
    const isOpen = session && ["active", "bill_requested"].includes(session.status);
    if (table && isOpen && session.tableNumber === table.tableNumber) {
      navigate("/menu", { replace: true });
    }
  }, [table, session, navigate]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined })); // clear that field's error while typing
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const found = validateJoinForm(form);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }

    setSubmitting(true);
    try {
      await join({ qrToken, name: form.name.trim(), phone: cleanPhone(form.phone) });
      toast.success(`Welcome, ${form.name.trim()}!`);
      navigate("/menu", { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const restaurantName = settingsQuery.data?.restaurantName || "ScanDine";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
          <UtensilsCrossed className="h-7 w-7" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{restaurantName}</h1>
          <p className="text-sm text-muted-foreground">Order from your table, pay when you are done</p>
        </div>
      </div>

      {/* Loading */}
      {tableQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {/* Wrong / disabled QR */}
      {tableQuery.isError && (
        <Card className="border-destructive/30">
          <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
            <AlertCircle className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">QR code not valid</h2>
            <p className="text-sm text-muted-foreground">{getErrorMessage(tableQuery.error)}</p>
            <Button variant="outline" onClick={() => tableQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Join form */}
      {table && (
        <>
          <Card className="mb-5 bg-primary/5">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-2xl font-bold text-primary-foreground">
                {table.tableNumber}
              </div>
              <div>
                <p className="text-sm text-muted-foreground">You are sitting at</p>
                <p className="text-xl font-semibold">Table {table.tableNumber}</p>
              </div>
            </CardContent>
          </Card>

          {table.isOccupied && (
            <div className="mb-5 flex items-start gap-3 rounded-lg border bg-accent p-4 text-sm">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>
                Someone is already ordering at this table. Enter your details to <b>join them</b>. Everyone
                shares one bill.
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="name">Your name</Label>
              <Input
                id="name"
                placeholder="e.g. Rahul"
                autoComplete="given-name"
                maxLength={50}
                value={form.name}
                onChange={handleChange("name")}
                aria-invalid={Boolean(errors.name)}
              />
              {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Mobile number</Label>
              <Input
                id="phone"
                type="tel"
                inputMode="numeric"
                placeholder="98765 43210"
                autoComplete="tel"
                maxLength={15}
                value={form.phone}
                onChange={handleChange("phone")}
                aria-invalid={Boolean(errors.phone)}
              />
              {errors.phone && <p className="text-sm text-destructive">{errors.phone}</p>}
              <p className="text-xs text-muted-foreground">
                Used only for your bill and coupons. We do not send spam.
              </p>
            </div>

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              {table.isOccupied ? "Join table" : "Start ordering"}
            </Button>
          </form>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <QrCode className="h-3.5 w-3.5" /> Powered by ScanDine
          </p>
        </>
      )}
    </main>
  );
}
