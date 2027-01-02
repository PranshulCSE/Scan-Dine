// All pages of the app. Customer pages first, admin pages under /admin.
// Placeholders are replaced one by one in the next commits.
import { Routes, Route } from "react-router-dom";
import Home from "@/pages/Home";
import Placeholder from "@/pages/Placeholder";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />

      {/* Customer side */}
      <Route path="/t/:qrToken" element={<Placeholder title="Join your table" />} />
      <Route path="/menu" element={<Placeholder title="Menu" />} />
      <Route path="/cart" element={<Placeholder title="Your cart" />} />
      <Route path="/my-table" element={<Placeholder title="My table" />} />
      <Route path="/bill" element={<Placeholder title="Bill and payment" />} />

      {/* Admin side */}
      <Route path="/admin/login" element={<Placeholder title="Admin login" />} />
      <Route path="/admin/*" element={<Placeholder title="Admin dashboard" />} />

      <Route path="*" element={<Placeholder title="Page not found" />} />
    </Routes>
  );
}
