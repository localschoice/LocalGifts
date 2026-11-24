import { createClient } from "@supabase/supabase-js";

// We need a client with the service role key to bypass RLS for server-side uploads
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export let supabaseAdmin;
if (supabaseUrl && supabaseServiceKey) {
  supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
} else {
  console.warn(
    "[Supabase Storage] Missing SUPABASE_SERVICE_ROLE_KEY in environment variables. Uploads will fail.",
  );
}

/**
 * Uploads an image for a location to Supabase Storage.
 * @param {string} locationId - The ID of the location.
 * @param {Buffer} fileBuffer - The image file buffer.
 * @param {string} mimeType - The MIME type of the image (e.g., 'image/jpeg', 'image/png').
 * @returns {Promise<string>} - The public URL of the uploaded image.
 */
export async function uploadLocationImage(locationId, fileBuffer, mimeType) {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client not initialized. Check SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  let ext = "";
  if (mimeType === "image/jpeg") {
    ext = "jpg";
  } else if (mimeType === "image/png") {
    ext = "png";
  } else if (mimeType === "image/webp") {
    ext = "webp";
  } else {
    throw new Error("Unsupported MIME type");
  }

  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const path = `${locationId}/${timestamp}-${random}.${ext}`;

  const { error } = await supabaseAdmin.storage
    .from("location-images")
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    console.error("[Supabase Storage] Upload error:", error);
    throw new Error("Image upload failed");
  }

  const { data } = supabaseAdmin.storage
    .from("location-images")
    .getPublicUrl(path);

  return data.publicUrl;
}

/**
 * Uploads a menu file (image or PDF) for a location to Supabase Storage.
 * @param {string} locationId
 * @param {Buffer} fileBuffer
 * @param {string} mimeType - image/jpeg, image/png, image/webp, or application/pdf
 * @returns {Promise<string>} - The public URL of the uploaded file.
 */
export async function uploadLocationMenuFile(locationId, fileBuffer, mimeType) {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client not initialized. Check SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  const extMap = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };

  const ext = extMap[mimeType];
  if (!ext) {
    throw new Error("Unsupported MIME type");
  }

  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const path = `${locationId}/${timestamp}-${random}.${ext}`;

  const { error } = await supabaseAdmin.storage
    .from("location-menus")
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    console.error("[Supabase Storage] Menu upload error:", error);
    throw new Error("Menu file upload failed");
  }

  const { data } = supabaseAdmin.storage
    .from("location-menus")
    .getPublicUrl(path);

  return data.publicUrl;
}

// A4 Photo Menu. Private: an object here is unreachable without a signed link, and the API only signs for an owner or a LIVE business.
const MENU_PHOTO_BUCKET = "location-menu-photos";
const MENU_PHOTO_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * @returns {Promise<string>} the object path, always inside this location's own folder
 */
export async function uploadMenuPhoto(locationId, fileBuffer, mimeType) {
  const ext = MENU_PHOTO_EXT[mimeType];
  if (!ext) throw new Error("Unsupported MIME type");

  const path = `${locationId}/${Date.now()}-${Math.random().toString(36).substring(2, 10)}.${ext}`;
  const { error } = await supabaseAdmin.storage
    .from(MENU_PHOTO_BUCKET)
    .upload(path, fileBuffer, { contentType: mimeType, upsert: false });

  if (error) {
    console.error("[Supabase Storage] Menu photo upload error:", error);
    throw new Error("Menu photo upload failed");
  }
  return path;
}

export async function deleteMenuPhoto(path) {
  const { error } = await supabaseAdmin.storage.from(MENU_PHOTO_BUCKET).remove([path]);
  if (error) {
    console.error("[Supabase Storage] Menu photo remove error:", error);
    throw new Error("Menu photo removal failed");
  }
}

/**
 * @param {string[]} paths
 * @param {number} expiresIn - seconds
 * @returns {Promise<Map<string, string>>} object path -> time-limited link
 */
export async function signMenuPhotos(paths, expiresIn) {
  if (paths.length === 0) return new Map();
  const { data, error } = await supabaseAdmin.storage.from(MENU_PHOTO_BUCKET).createSignedUrls(paths, expiresIn);
  if (error) throw error;
  return new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

/**
 * Removes a menu file from Supabase Storage.
 * @param {string} url - The public URL of the file.
 */
export async function deleteLocationMenuFile(url) {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client not initialized. Check SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  const bucketPath = "location-menus/";
  const index = url.indexOf(bucketPath);
  if (index === -1) {
    throw new Error("Invalid Supabase storage URL");
  }

  const path = url.substring(index + bucketPath.length);

  const { error } = await supabaseAdmin.storage
    .from("location-menus")
    .remove([path]);

  if (error) {
    console.error("[Supabase Storage] Menu remove error:", error);
    throw new Error("Menu file removal failed");
  }
}

/**
 * Removes an image from Supabase Storage.
 * @param {string} url - The public URL of the image.
 */
export async function deleteLocationImage(url) {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client not initialized. Check SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  // Extract the path from the URL
  // e.g., https://.../storage/v1/object/public/location-images/123/1234-xyz.jpg
  const bucketPath = "location-images/";
  const index = url.indexOf(bucketPath);
  if (index === -1) {
    throw new Error("Invalid Supabase storage URL");
  }

  const path = url.substring(index + bucketPath.length);

  const { error } = await supabaseAdmin.storage
    .from("location-images")
    .remove([path]);

  if (error) {
    console.error("[Supabase Storage] Remove error:", error);
    throw new Error("Image removal failed");
  }
}

/**
 * Uploads a category/subcategory image to Supabase Storage.
 * @param {Buffer} fileBuffer - The image file buffer.
 * @param {string} mimeType - The MIME type of the image.
 * @returns {Promise<string>} - The public URL of the uploaded image.
 */
export async function uploadCategoryImage(fileBuffer, mimeType) {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client not initialized. Check SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  let ext = "png";
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") {
    ext = "jpg";
  } else if (mimeType === "image/png") {
    ext = "png";
  } else if (mimeType === "image/webp") {
    ext = "webp";
  } else if (mimeType === "image/svg+xml") {
    ext = "svg";
  }

  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const path = `categories/${timestamp}-${random}.${ext}`;

  const { error } = await supabaseAdmin.storage
    .from("location-images")
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (error) {
    console.error("[Supabase Storage] Category image upload error:", error);
    throw new Error("Category image upload failed");
  }

  const { data } = supabaseAdmin.storage
    .from("location-images")
    .getPublicUrl(path);

  return data.publicUrl;
}

/**
 * Uploads a video message for a gift or card to Supabase Storage.
 * @param {Buffer} fileBuffer - The video file buffer.
 * @param {string} mimeType - The MIME type of the video.
 * @returns {Promise<string>} - The public URL of the uploaded video.
 */
export async function uploadGiftVideo(fileBuffer, mimeType) {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client not initialized. Check SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  const extMap = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "video/x-m4v": "m4v",
    "video/ogg": "ogv",
  };

  const ext = extMap[mimeType] || "mp4";
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const path = `video-messages/${timestamp}-${random}.${ext}`;

  const { error } = await supabaseAdmin.storage
    .from("gift-videos")
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    console.error("[Supabase Storage] Gift video upload error:", error);
    throw new Error("Gift video upload failed");
  }

  const { data } = supabaseAdmin.storage
    .from("gift-videos")
    .getPublicUrl(path);

  return data.publicUrl;
}
