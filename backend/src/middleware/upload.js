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

export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE },
  fileFilter,
}).single("image");
