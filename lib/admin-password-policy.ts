import { createHash, timingSafeEqual } from "node:crypto";

/** Compare fixed-size digests of exact UTF-16 code units, never normalize secrets. */
export function compareAdminPassword(candidate: unknown, expected: unknown, maxLength = 4096): boolean {
  if (typeof candidate !== "string" || typeof expected !== "string" || !expected.length ||
      !Number.isSafeInteger(maxLength) || maxLength < 1 || candidate.length > maxLength || expected.length > maxLength) return false;
  const digest = (value: string) => createHash("sha256").update(value, "utf16le").digest();
  return timingSafeEqual(digest(candidate), digest(expected));
}
