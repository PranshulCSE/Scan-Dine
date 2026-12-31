// Uploads one menu image to Cloudinary and returns its URL.
// The admin form then saves this URL in the menu item's "image" field.

import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendResponse } from "../utils/sendResponse.js";

// POST /api/admin/upload   (form-data, field name: image)
export const uploadMenuImage = asyncHandler(async (req, res) => {
  if (!isCloudinaryConfigured) {
    throw new ApiError(503, "Image upload is not configured on the server");
  }
  if (!req.file) {
    throw new ApiError(400, "Please choose an image (field name: image)");
  }

  // cloudinary's upload_stream works with callbacks, so we wrap it in a Promise
  const imageUrl = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "scandine/menu",
        resource_type: "image",
        // Shrink big photos so the menu loads fast on mobile data
        transformation: [{ width: 800, height: 800, crop: "limit", quality: "auto", fetch_format: "auto" }],
        timeout: 60000, // give up after 60 seconds instead of waiting forever
      },
      (error, result) => (error ? reject(error) : resolve(result.secure_url))
    );
    stream.end(req.file.buffer);
  });

  sendResponse(res, 201, { url: imageUrl }, "Image uploaded");
});
