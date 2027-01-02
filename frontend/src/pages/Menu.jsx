// TEMPORARY screen: proves the join flow works. The real menu replaces this in the next commit.

import { Link } from "react-router-dom";
import { Users } from "lucide-react";
import { useSession } from "@/context/SessionContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function Menu() {
  const { session, leave } = useSession();
  if (!session) return null; // RequireSession shows the loader

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-8">
      <h1 className="text-2xl font-bold">You are at Table {session.tableNumber}</h1>

      <Card>
        <CardContent className="space-y-2 p-5">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Users className="h-4 w-4 text-primary" /> At this table
          </p>
          <ul className="list-disc pl-6 text-sm">
            {session.customers.map((customer, index) => (
              <li key={index}>{customer.name}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">The menu screen is coming in the next commit.</p>

      <Button variant="outline" onClick={leave} asChild>
        <Link to="/">Leave table (testing)</Link>
      </Button>
    </main>
  );
}
