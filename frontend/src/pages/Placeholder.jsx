// Temporary page used for routes that are built in the next commits.
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export default function Placeholder({ title }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-muted-foreground">This screen is coming in an upcoming commit.</p>
      <Button asChild variant="outline">
        <Link to="/">Home</Link>
      </Button>
    </div>
  );
}
