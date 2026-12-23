// Reads an uploaded image from a multipart/form-data request using multer.
// The file is kept in memory (not saved on our disk) and then sent to Cloudinary.
//
// The frontend must send the file in a field named "image".

import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

const MAX_IMAGE_SIZE = 3 * 1024 * 1024; // 3 MB

// Accept only image files
const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new ApiError(400, "Only image files are allowed"));
  }
};

export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE },
  fileFilter,
}).single("image");