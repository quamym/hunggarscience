export const REVIEW_FLAGS_STORAGE_KEY = 'qmma_review_flags_v1';

export function normalizeReviewFlags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const code = item.trim().toUpperCase();
    if (!code || code.length > 32 || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

export function loadReviewFlags(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REVIEW_FLAGS_STORAGE_KEY);
    if (!raw) return [];
    return normalizeReviewFlags(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveReviewFlags(codes: readonly string[]): string[] {
  const normalized = normalizeReviewFlags(codes);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REVIEW_FLAGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Non-fatal storage error
    }
  }
  return normalized;
}

export function toggleReviewFlagInList(
  current: readonly string[],
  code: string
): string[] {
  const clean = code.trim().toUpperCase();
  if (!clean) return normalizeReviewFlags(current);
  const existing = normalizeReviewFlags(current);
  return existing.includes(clean)
    ? existing.filter((c) => c !== clean)
    : [...existing, clean];
}

export function removeReviewFlagInList(
  current: readonly string[],
  code: string
): string[] {
  const clean = code.trim().toUpperCase();
  return normalizeReviewFlags(current).filter((c) => c !== clean);
}
