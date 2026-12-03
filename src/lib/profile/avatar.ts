// src/lib/profile/avatar.ts

export const AVATAR_BUCKET = "avatars";
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB

export const AVATAR_ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedAvatarMime = (typeof AVATAR_ALLOWED_MIMES)[number];

const MIME_TO_EXT: Record<AllowedAvatarMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

/**
 * Inspects file header magic bytes to confirm actual image format
 * (prevents disguised HTML/SVG/script uploads).
 */
export function detectImageFormatFromBytes(
  bytes: Uint8Array
): { mime: AllowedAvatarMime; ext: string } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }

  return null;
}

export interface AvatarValidationResult {
  valid: boolean;
  error?: string;
  mime?: AllowedAvatarMime;
  ext?: string;
}

export function validateAvatarUpload(
  meta: { type: string; size: number },
  bytes: Uint8Array
): AvatarValidationResult {
  if (!bytes || bytes.length === 0 || meta.size <= 0) {
    return { valid: false, error: "Please select a valid image file." };
  }
  if (meta.size > AVATAR_MAX_BYTES || bytes.length > AVATAR_MAX_BYTES) {
    return { valid: false, error: "Profile picture must be 2 MB or smaller." };
  }
  if (!AVATAR_ALLOWED_MIMES.includes(meta.type as AllowedAvatarMime)) {
    return {
      valid: false,
      error: "Only JPEG, PNG, and WebP images are supported.",
    };
  }

  const detected = detectImageFormatFromBytes(bytes);
  if (!detected) {
    return {
      valid: false,
      error: "File content is not a valid JPEG, PNG, or WebP image.",
    };
  }
  if (detected.mime !== meta.type) {
    return {
      valid: false,
      error: "File extension/MIME type does not match actual image content.",
    };
  }

  return {
    valid: true,
    mime: detected.mime,
    ext: MIME_TO_EXT[detected.mime],
  };
}

/**
 * Generates a traversal-safe private storage object key scoped strictly to userId.
 */
export function buildSafeAvatarPath(
  userId: string,
  ext: string,
  timestamp = Date.now()
): string {
  if (!isValidUuid(userId)) {
    throw new Error("Invalid user identifier for avatar path.");
  }
  const safeExt = ext === "jpg" || ext === "png" || ext === "webp" ? ext : null;
  if (!safeExt) {
    throw new Error("Unsupported avatar extension.");
  }
  return `${userId}/avatar-${timestamp}.${safeExt}`;
}

/**
 * Verifies a stored avatar object key belongs strictly to userId and contains no traversal segments.
 */
export function isOwnedAvatarPath(userId: string, objectPath: string | null | undefined): boolean {
  if (!objectPath || !isValidUuid(userId)) return false;
  if (objectPath.includes("..") || objectPath.includes("\\") || objectPath.startsWith("/")) {
    return false;
  }
  const prefix = `${userId}/`;
  if (!objectPath.startsWith(prefix)) return false;
  const filename = objectPath.slice(prefix.length);
  return /^avatar-\d+\.(jpg|png|webp)$/.test(filename);
}

/**
 * Builds the authenticated proxy URL for rendering a user's private avatar.
 */
export function getAvatarProxyUrl(
  userId: string,
  avatarUrl: string | null | undefined
): string | null {
  if (!avatarUrl) return null;
  if (avatarUrl.startsWith("/api/avatar/")) return avatarUrl;
  return `/api/avatar/${encodeURIComponent(userId)}?v=${encodeURIComponent(avatarUrl)}`;
}
