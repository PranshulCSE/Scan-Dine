// "cn" joins class names and resolves Tailwind conflicts (px-2 + px-4 -> px-4).
// Every shadcn/ui component uses it.
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs) => twMerge(clsx(inputs));
