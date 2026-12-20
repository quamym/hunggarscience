import path from 'node:path';

export type ProtectedMediaKind = 'book' | 'diagrams';

export const PROTECTED_MEDIA_MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.webp': 'image/webp',
  '.html': 'text/html; charset=utf-8',
};

export interface ResolvedProtectedMediaFile {
  relativePath: string;
  absolutePath: string;
  ext: '.webp' | '.html';
  contentType: string;
  isHtml: boolean;
}

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;

function isSafeSegment(raw: string): boolean {
  if (!raw || raw.includes('\0') || /%00/i.test(raw)) return false;

  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return false;
  }

  for (const candidate of [raw, decoded]) {
    if (
      !candidate ||
      candidate === '.' ||
      candidate === '..' ||
      candidate.startsWith('.') ||
      candidate.includes('..') ||
      candidate.includes('/') ||
      candidate.includes('\\') ||
      candidate.includes('\0') ||
      !SAFE_SEGMENT_RE.test(candidate)
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Safely resolves a protected media path inside `protected_media/<kind>/`,
 * preventing directory traversal, null-byte injection, hidden files, and
 * non-allowlisted file extensions.
 */
export function resolveProtectedMediaFile(
  kind: ProtectedMediaKind,
  slugSegments: readonly string[] | undefined | null,
  rootDir: string = process.cwd()
): ResolvedProtectedMediaFile | null {
  if (kind !== 'book' && kind !== 'diagrams') return null;
  if (!Array.isArray(slugSegments) || slugSegments.length === 0) return null;

  for (const seg of slugSegments) {
    if (typeof seg !== 'string' || !isSafeSegment(seg)) {
      return null;
    }
  }

  const relativePath = path.posix.join(...slugSegments);
  const ext = path.posix.extname(relativePath).toLowerCase();
  const contentType = PROTECTED_MEDIA_MIME_BY_EXT[ext];
  if (!contentType) return null;

  const baseDir = path.resolve(rootDir, 'protected_media', kind);
  const absolutePath = path.resolve(baseDir, ...slugSegments);
  if (!absolutePath.startsWith(baseDir + path.sep)) {
    return null;
  }

  return {
    relativePath,
    absolutePath,
    ext: ext as '.webp' | '.html',
    contentType,
    isHtml: ext === '.html',
  };
}
