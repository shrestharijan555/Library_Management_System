// src/lib/profile/client-image.ts
"use client";

/** Maximum raw input file size accepted from user's device before client optimization (20 MB). */
export const AVATAR_MAX_RAW_INPUT_BYTES = 20 * 1024 * 1024;
/** Maximum decoded source dimension to guard against decompression bombs. */
export const AVATAR_MAX_SOURCE_DIMENSION = 12000;
/** Maximum decoded source pixel count (64 megapixels). */
export const AVATAR_MAX_SOURCE_PIXELS = 64_000_000;
/** Standard square avatar output dimension (px). */
export const AVATAR_TARGET_DIMENSION = 512;
/** Target compressed output size (350 KB — well within 200-400 KB range and 2 MB server limit). */
export const AVATAR_TARGET_MAX_BYTES = 350 * 1024;

export interface DecodedImageSource {
  width: number;
  height: number;
  drawTo: (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ) => void;
  cleanup: () => void;
}

export interface OptimizedAvatarOutput {
  file: File;
  originalBytes: number;
  optimizedBytes: number;
  width: number;
  height: number;
  mime: "image/webp" | "image/jpeg";
}

/**
 * Decodes an image File with EXIF orientation awareness and decompression-bomb checks.
 */
export async function decodeImageSafely(file: File): Promise<DecodedImageSource> {
  if (file.size <= 0) {
    throw new Error("Selected file is empty.");
  }
  if (file.size > AVATAR_MAX_RAW_INPUT_BYTES) {
    throw new Error("Image file is too large (maximum 20 MB before optimization).");
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Please select an image file (JPEG, PNG, or WebP).");
  }

  // Prefer createImageBitmap with EXIF orientation handling when available
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      if (
        bitmap.width > AVATAR_MAX_SOURCE_DIMENSION ||
        bitmap.height > AVATAR_MAX_SOURCE_DIMENSION ||
        bitmap.width * bitmap.height > AVATAR_MAX_SOURCE_PIXELS
      ) {
        bitmap.close();
        throw new Error("Image dimensions are too large to process safely.");
      }
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawTo: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
          ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
        },
        cleanup: () => bitmap.close(),
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes("too large")) {
        throw err;
      }
      // Fall back to HTMLImageElement if createImageBitmap options aren't supported
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      el.src = objectUrl;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (
      width <= 0 ||
      height <= 0 ||
      width > AVATAR_MAX_SOURCE_DIMENSION ||
      height > AVATAR_MAX_SOURCE_DIMENSION ||
      width * height > AVATAR_MAX_SOURCE_PIXELS
    ) {
      URL.revokeObjectURL(objectUrl);
      throw new Error("Image dimensions are invalid or too large to process safely.");
    }

    return {
      width,
      height,
      drawTo: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      },
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: "image/webp" | "image/jpeg",
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

/**
 * Automatically center-crops (with optional zoom 1.0..2.5), resizes to max 512x512,
 * and compresses into WebP (or JPEG fallback) targeting <= 350 KB.
 */
export async function optimizeAvatarImage(
  file: File,
  options?: { zoom?: number; maxDimension?: number }
): Promise<OptimizedAvatarOutput> {
  const zoom = Math.min(2.5, Math.max(1, options?.zoom ?? 1));
  const maxDim = options?.maxDimension ?? AVATAR_TARGET_DIMENSION;

  const decoded = await decodeImageSafely(file);
  try {
    const minSide = Math.min(decoded.width, decoded.height);
    const cropSize = minSide / zoom;
    const sx = (decoded.width - cropSize) / 2;
    const sy = (decoded.height - cropSize) / 2;

    const outSize = Math.min(maxDim, Math.max(64, Math.round(cropSize)));
    const canvas = document.createElement("canvas");
    canvas.width = outSize;
    canvas.height = outSize;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser canvas is unavailable for image optimization.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.drawTo(ctx, sx, sy, cropSize, cropSize, 0, 0, outSize, outSize);

    // Prefer WebP when the browser encoder produces image/webp; otherwise fall back to JPEG
    const qualities = [0.86, 0.76, 0.66, 0.56];
    let chosenBlob: Blob | null = null;
    let chosenMime: "image/webp" | "image/jpeg" = "image/webp";

    const probeWebp = await canvasToBlob(canvas, "image/webp", 0.86);
    const supportsWebp = Boolean(probeWebp && probeWebp.type === "image/webp");
    chosenMime = supportsWebp ? "image/webp" : "image/jpeg";

    // If falling back to JPEG, composite transparent PNGs over a clean white background
    if (chosenMime === "image/jpeg") {
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outSize, outSize);
      ctx.globalCompositeOperation = "source-over";
    }

    for (const q of qualities) {
      const blob =
        q === 0.86 && supportsWebp && probeWebp
          ? probeWebp
          : await canvasToBlob(canvas, chosenMime, q);
      if (!blob) continue;
      chosenBlob = blob;
      if (blob.size <= AVATAR_TARGET_MAX_BYTES) {
        break;
      }
    }

    if (!chosenBlob) {
      throw new Error("Failed to compress profile picture.");
    }

    const ext = chosenMime === "image/webp" ? "webp" : "jpg";
    const optimizedFile = new File([chosenBlob], `avatar.${ext}`, {
      type: chosenMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalBytes: file.size,
      optimizedBytes: optimizedFile.size,
      width: outSize,
      height: outSize,
      mime: chosenMime,
    };
  } finally {
    decoded.cleanup();
  }
}
