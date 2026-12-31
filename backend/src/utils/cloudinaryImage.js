// Removes a menu photo from Cloudinary when the dish is deleted or gets a new photo,
// so old files do not pile up in the storage forever.
// Only images in OUR "scandine/menu" folder are touched (a pasted link to some other site is ignored).
// If anything goes wrong we only log it: the dish change itself must never fail because of this.

import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";
import { env } from "../config/env.js";

// https://res.cloudinary.com/<cloud>/image/upload/v123/scandine/menu/abc123.jpg  ->  "scandine/menu/abc123"
const publicIdFromUrl = (url) => {
  if (!url || !env.cloudinaryCloudName) return null;
  // Only OUR cloud (the cloud name is escaped), optional version folder, optional ?query string
  const cloud = env.cloudinaryCloudName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `^https://res\\.cloudinary\\.com/${cloud}/image/upload/(?:[^/]+/)*?(scandine/menu/[^/.?#]+)\\.[a-z0-9]+(?:\\?.*)?$`,
    "i"
  );
  const match = pattern.exec(url);
  return match ? match[1] : null;
};

export const deleteCloudinaryImage = async (url) => {
  if (!isCloudinaryConfigured) return;
  const publicId = publicIdFromUrl(url);
  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.error("[cloudinary] could not delete old image:", error.message);
  }
};
