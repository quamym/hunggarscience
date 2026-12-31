import { readFile } from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { getAuthenticatedProfile } from '@/lib/guards';
import {
  resolveProtectedMediaFile,
  type ProtectedMediaKind,
} from '@/lib/protectedMedia';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

function deniedJson(
  body: Record<string, string>,
  status: 401 | 403 | 404
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export async function serveProtectedMedia(
  kind: ProtectedMediaKind,
  paramsPromise: Promise<{ slug?: string[] }>
): Promise<NextResponse> {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    return deniedJson({ error: 'Authentication required' }, 401);
  }

  if (user.account_status === 'SUSPENDED') {
    return deniedJson({ error: 'Account suspended', code: 'SUSPENDED' }, 403);
  }

  if (
    user.role !== 'ADMIN_SHIFU' &&
    ((user.account_status !== 'ACTIVE' && user.account_status !== 'PAUSED') ||
      user.signed_waiver_version !== CURRENT_WAIVER_VERSION)
  ) {
    return deniedJson({ error: 'Onboarding waivers required' }, 403);
  }

  const { slug } = await paramsPromise;
  const resolved = resolveProtectedMediaFile(kind, slug);
  if (!resolved) {
    return deniedJson({ error: 'Not found' }, 404);
  }

  try {
    const fileBytes = await readFile(resolved.absolutePath);
    const headers: Record<string, string> = {
      'Content-Type': resolved.contentType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    };
    if (resolved.isHtml) {
      headers['Content-Security-Policy'] = "frame-ancestors 'self'";
      headers['X-Frame-Options'] = 'SAMEORIGIN';
    }
    return new NextResponse(new Uint8Array(fileBytes), {
      status: 200,
      headers,
    });
  } catch (err) {
    console.error(
      '[protectedMedia] readFile failed:',
      kind,
      resolved.relativePath,
      err instanceof Error ? err.message : 'unknown'
    );
    return deniedJson({ error: 'Not found' }, 404);
  }
}
