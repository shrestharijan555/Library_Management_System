// src/lib/profile/bio-validation.ts

export const BIO_MAX_LENGTH = 250;

export interface BioValidationResult {
  valid: boolean;
  value: string | null;
  error?: string;
}

/**
 * Sanitizes and validates a reader bio (safe for both client and server use).
 * - Normalizes line endings, trims outer whitespace, collapses excessive blank lines.
 * - Rejects HTML/script tags to prevent unsafe markup while preserving ordinary text & line breaks.
 * - Enforces maximum length (250 characters).
 */
export function sanitizeAndValidateBio(raw: string | null | undefined): BioValidationResult {
  if (raw == null) {
    return { valid: true, value: null };
  }

  const normalized = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (normalized.length === 0) {
    return { valid: true, value: null };
  }

  if (normalized.length > BIO_MAX_LENGTH) {
    return {
      valid: false,
      value: null,
      error: `Bio must be ${BIO_MAX_LENGTH} characters or fewer.`,
    };
  }

  if (/<\/?[a-z][^>]*>/i.test(normalized) || /javascript:/i.test(normalized)) {
    return {
      valid: false,
      value: null,
      error: "Bio must contain plain text only (HTML tags and scripts are not allowed).",
    };
  }

  return { valid: true, value: normalized };
}
