// Landing page. Guests normally arrive from a table QR (/t/:qrToken), not here,
// but this page confirms the app and the API are both running.
import { useQuery } from "@tanstack/react-query";
import { QrCode, CheckCircle2, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export default function Home() {
  // Calls GET /api/settings/public to prove the backend connection works
  const { data, isLoading, isError } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => api.get("/settings/public"),
    retry: false,
  });

  return (
    <main className="container flex min-h-screen max-w-md flex-col justify-center gap-6 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
          <QrCode className="h-8 w-8" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight">ScanDine</h1>
        <p className="text-muted-foreground">Scan the QR code on your table to see the menu and order.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Server status</CardTitle>
          <CardDescription>Developer check: is the API reachable?</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <Skeleton className="h-6 w-40" />}
          {isError && (
            <Badge variant="destructive" className="gap-1">
              <XCircle className="h-3.5 w-3.5" /> API not reachable. Is the backend running?
            </Badge>
          )}
          {data && (
            <Badge variant="success" className="gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Connected to {data.restaurantName || "the restaurant"}
            </Badge>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
