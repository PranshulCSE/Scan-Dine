// Cloudinary is the service where we store menu images.
// If the keys are not set in .env, the app still runs, only image upload is disabled.

import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

export const isCloudinaryConfigured = Boolean(
  env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret
);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.cloudinaryCloudName,
    api_key: env.cloudinaryApiKey,
    api_secret: env.cloudinaryApiSecret,
    secure: true,
  });
}

export default cloudinary;