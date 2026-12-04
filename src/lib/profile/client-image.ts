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

export interface CropOptimizeOptions {
  zoom?: number;
  /** Normalized pan offset in [-1, 1] along X axis (0 = centered) */
  offsetX?: number;
  /** Normalized pan offset in [-1, 1] along Y axis (0 = centered) */
  offsetY?: number;
  /** Target output width in pixels (defaults to 512) */
  outputWidth?: number;
  /** Target output height in pixels (defaults to 512) */
  outputHeight?: number;
  /** Target maximum compressed bytes (defaults to 350 KB) */
  targetMaxBytes?: number;
  /** Base filename without extension */
  fileNameBase?: string;
}

/**
 * Automatically crops (with zoom 1.0..3.0 and pan offsetX/offsetY), resizes to target
 * dimensions, preserves EXIF orientation & transparent PNGs, and compresses into WebP/JPEG.
 */
export async function optimizeCroppedImage(
  file: File,
  options?: CropOptimizeOptions
): Promise<OptimizedAvatarOutput> {
  const zoom = Math.min(3, Math.max(1, options?.zoom ?? 1));
  const offsetX = Math.min(1, Math.max(-1, options?.offsetX ?? 0));
  const offsetY = Math.min(1, Math.max(-1, options?.offsetY ?? 0));
  const targetW = options?.outputWidth ?? AVATAR_TARGET_DIMENSION;
  const targetH = options?.outputHeight ?? AVATAR_TARGET_DIMENSION;
  const targetMaxBytes = options?.targetMaxBytes ?? AVATAR_TARGET_MAX_BYTES;
  const fileNameBase = options?.fileNameBase ?? "avatar";
  const targetAspect = targetW / targetH;

  const decoded = await decodeImageSafely(file);
  try {
    // Compute largest base crop rectangle matching targetAspect inside source image
    const srcAspect = decoded.width / decoded.height;
    let baseCropW: number;
    let baseCropH: number;
    if (srcAspect > targetAspect) {
      baseCropH = decoded.height;
      baseCropW = baseCropH * targetAspect;
    } else {
      baseCropW = decoded.width;
      baseCropH = baseCropW / targetAspect;
    }

    const cropW = baseCropW / zoom;
    const cropH = baseCropH / zoom;

    const maxPanX = Math.max(0, (decoded.width - cropW) / 2);
    const maxPanY = Math.max(0, (decoded.height - cropH) / 2);

    const sx = (decoded.width - cropW) / 2 - offsetX * maxPanX;
    const sy = (decoded.height - cropH) / 2 - offsetY * maxPanY;

    const scale = Math.min(1, targetW / cropW, targetH / cropH);
    const outW = Math.max(64, Math.round(cropW * scale));
    const outH = Math.max(64, Math.round(cropH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser canvas is unavailable for image optimization.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.drawTo(ctx, sx, sy, cropW, cropH, 0, 0, outW, outH);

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
      ctx.fillRect(0, 0, outW, outH);
      ctx.globalCompositeOperation = "source-over";
    }

    for (const q of qualities) {
      const blob =
        q === 0.86 && supportsWebp && probeWebp
          ? probeWebp
          : await canvasToBlob(canvas, chosenMime, q);
      if (!blob) continue;
      chosenBlob = blob;
      if (blob.size <= targetMaxBytes) {
        break;
      }
    }

    if (!chosenBlob) {
      throw new Error("Failed to compress image.");
    }

    const ext = chosenMime === "image/webp" ? "webp" : "jpg";
    const optimizedFile = new File([chosenBlob], `${fileNameBase}.${ext}`, {
      type: chosenMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalBytes: file.size,
      optimizedBytes: optimizedFile.size,
      width: outW,
      height: outH,
      mime: chosenMime,
    };
  } finally {
    decoded.cleanup();
  }
}

/** Backwards-compatible wrapper for square profile picture optimization. */
export async function optimizeAvatarImage(
  file: File,
  options?: { zoom?: number; maxDimension?: number; offsetX?: number; offsetY?: number }
): Promise<OptimizedAvatarOutput> {
  const dim = options?.maxDimension ?? AVATAR_TARGET_DIMENSION;
  return optimizeCroppedImage(file, {
    zoom: options?.zoom,
    offsetX: options?.offsetX,
    offsetY: options?.offsetY,
    outputWidth: dim,
    outputHeight: dim,
    targetMaxBytes: AVATAR_TARGET_MAX_BYTES,
    fileNameBase: "avatar",
  });
}
