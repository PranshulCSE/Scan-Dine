// A web address that is safe to show in <img src> / <a href>.
// z.string().url() also accepts "javascript:alert(1)" and "data:..." which can run code
// in the browser, so we allow only http and https.

import { z } from "zod";

export const httpUrl = (message = "Enter a valid web link") =>
  z
    .string()
    .trim()
    .url(message)
    .refine((value) => {
      try {
        const { protocol } = new URL(value);
        return protocol === "https:" || protocol === "http:";
      } catch {
        return false;
      }
    }, "Link must start with http:// or https://");
