// src/components/ui/image-crop-modal.tsx
/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  X,
  Move,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  optimizeCroppedImage,
  type OptimizedAvatarOutput,
} from "@/lib/profile/client-image";

export interface ImageCropModalProps {
  file: File | null;
  title?: string;
  /** "circle" for profile avatars (1:1), "cover" for book covers (2:3) */
  variant?: "circle" | "cover";
  outputWidth?: number;
  outputHeight?: number;
  targetMaxBytes?: number;
  fileNameBase?: string;
  isSaving?: boolean;
  onCancel: () => void;
  onConfirm: (result: OptimizedAvatarOutput) => void | Promise<void>;
}

export function ImageCropModal({
  file,
  title = "Adjust Image",
  variant = "circle",
  outputWidth = variant === "cover" ? 600 : 512,
  outputHeight = variant === "cover" ? 900 : 512,
  targetMaxBytes = variant === "cover" ? 450 * 1024 : 350 * 1024,
  fileNameBase = variant === "cover" ? "book-cover" : "avatar",
  isSaving = false,
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  const sourceUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const [prevFile, setPrevFile] = useState<File | null>(file);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (file !== prevFile) {
    setPrevFile(file);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setError(null);
  }

  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    };
  }, [sourceUrl]);

  if (!file || !sourceUrl) return null;

  const handleReset = () => {
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setError(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: offsetX,
      startY: offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragStartRef.current.clientX) / (rect.width * 0.5);
    const dy = (e.clientY - dragStartRef.current.clientY) / (rect.height * 0.5);
    setOffsetX(Math.min(1, Math.max(-1, dragStartRef.current.startX + dx)));
    setOffsetY(Math.min(1, Math.max(-1, dragStartRef.current.startY + dy)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  const handleApply = async () => {
    setIsProcessing(true);
    setError(null);
    try {
      const optimized = await optimizeCroppedImage(file, {
        zoom,
        offsetX,
        offsetY,
        outputWidth,
        outputHeight,
        targetMaxBytes,
        fileNameBase,
      });
      await onConfirm(optimized);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process image.");
    } finally {
      setIsProcessing(false);
    }
  };

  const busy = isProcessing || isSaving;
  const maxTranslatePct = ((zoom - 1) / (2 * zoom)) * 100 + 18;
  const translateX = offsetX * maxTranslatePct;
  const translateY = offsetY * maxTranslatePct;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-zinc-950/75 backdrop-blur-xs"
        onClick={() => !busy && onCancel()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
              {title}
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1 mt-0.5">
              <Move className="size-3" />
              Drag to reposition &bull; Zoom to frame
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close crop dialog"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Interactive Crop Viewport */}
        <div className="flex justify-center">
          <div
            ref={frameRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative overflow-hidden bg-zinc-950 select-none touch-none border-2 border-zinc-300 dark:border-zinc-700 shadow-inner ${
              isDragging ? "cursor-grabbing" : "cursor-grab"
            } ${
              variant === "circle"
                ? "size-64 rounded-full"
                : "h-72 w-48 rounded-xl"
            }`}
          >
            <img
              src={sourceUrl}
              alt="Crop preview"
              draggable={false}
              style={{
                transform: `translate(${translateX}%, ${translateY}%) scale(${zoom})`,
              }}
              className="h-full w-full object-cover transition-transform duration-75 will-change-transform"
            />
            {/* Subtle rule-of-thirds overlay */}
            <div className="pointer-events-none absolute inset-0 border border-white/25 rounded-[inherit]" />
          </div>
        </div>

        {/* Zoom & Reset Controls */}
        <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
            <span className="font-medium">Zoom ({zoom.toFixed(1)}x)</span>
            <button
              type="button"
              onClick={handleReset}
              disabled={busy}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="size-3" />
              Reset
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={busy || zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))}
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="size-4" />
            </button>
            <input
              id="crop-zoom-slider"
              type="range"
              min="1"
              max="3"
              step="0.05"
              value={zoom}
              disabled={busy}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="flex-1 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
            />
            <button
              type="button"
              aria-label="Zoom in"
              disabled={busy || zoom >= 3}
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.2).toFixed(1))))}
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="size-4" />
            </button>
          </div>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 text-center">
            Auto-optimizes to {outputWidth}&times;{outputHeight} WebP/JPEG (&le; {Math.round(targetMaxBytes / 1024)} KB)
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400 text-center">
            {error}
          </p>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleApply} disabled={busy} className="gap-1.5">
            {busy ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                {isSaving ? "Uploading..." : "Optimizing..."}
              </>
            ) : (
              <>
                <Check className="size-3.5" />
                Apply &amp; Save
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
