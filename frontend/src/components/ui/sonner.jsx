// Toast notifications (sonner). Show one anywhere with:  toast.success("Saved")
import { Toaster as Sonner } from "sonner";

const Toaster = (props) => <Sonner position="top-center" richColors closeButton {...props} />;

export { Toaster };
