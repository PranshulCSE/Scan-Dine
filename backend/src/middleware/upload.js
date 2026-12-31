// Reads an uploaded image from a multipart/form-data request using multer.
// The file is kept in memory (not saved on our disk) and then sent to Cloudinary.
//
// The frontend must send the file in a field named "image".

import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

const MAX_IMAGE_SIZE = 3 * 1024 * 1024; // 3 MB

// Accept only normal photo formats. SVG is NOT allowed: an SVG file can contain scripts.
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const fileFilter = (req, file, cb) => {
  if (ALLOWED_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ApiError(400, "Only JPG, PNG, WebP or GIF images are allowed"));
  }
};

const multerSingle = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE },
  fileFilter,
}).single("image");

// The mimetype header comes from the browser and can be faked. So we also look at the first
// bytes of the file (its "magic numbers"), which every real JPEG/PNG/WebP/GIF starts with.
const looksLikeImage = (buffer) =>
  (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) || // JPEG
  (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) || // PNG
  (buffer.length > 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") || // WebP
  (buffer.length > 6 && ["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString("ascii"))); // GIF

// Same usage as before in the routes: uploadImage is a middleware
export const uploadImage = (req, res, next) =>
  multerSingle(req, res, (error) => {
    if (error) return next(error);
    if (req.file && !looksLikeImage(req.file.buffer)) {
      return next(new ApiError(400, "The file is not a valid JPG, PNG, WebP or GIF image"));
    }
    next();
  });
