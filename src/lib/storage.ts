/**
 * Read a JSON array from localStorage and normalise every entry. Returns the
 * caller's `fallback` on the server, for a missing key, for malformed JSON or
 * a non-array value, and when storage is unavailable. `validate` returns null
 * for entries that must be dropped.
 */
export function readStoredArray<T>(
  key: string,
  validate: (item: unknown) => T | null,
  fallback: T[],
): T[] {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const out: T[] = [];
    for (const item of parsed) {
      const value = validate(item);
      if (value !== null) out.push(value);
    }
    return out;
  } catch {
    return fallback;
  }
}
