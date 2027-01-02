import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import {
  createBoundedSupabaseFetch,
  hasSupabaseAuthCookie,
  MIDDLEWARE_AUTH_TIMEOUT_MS,
  runWithTimeout,
} from '@/lib/supabaseFetch';

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  const incomingCookies = request.cookies.getAll();
  if (!hasSupabaseAuthCookie(incomingCookies)) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });
  let settled = false;
  const bounded = createBoundedSupabaseFetch({
    timeoutMs: MIDDLEWARE_AUTH_TIMEOUT_MS,
    totalBudgetMs: MIDDLEWARE_AUTH_TIMEOUT_MS,
    maxConsecutiveFailures: 2,
  });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        if (settled) return;
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        supabaseResponse = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
      },
    },
    global: {
      fetch: bounded.fetch,
    },
  });

  try {
    await runWithTimeout(
      () => supabase.auth.getUser(),
      MIDDLEWARE_AUTH_TIMEOUT_MS,
      () => bounded.abort()
    );
  } catch {
    // Allow request to proceed cleanly even if auth refresh hits a transient error or outage.
  } finally {
    settled = true;
    bounded.cleanup();
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/health|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3|mp4|m4a|pdf|css|js|map|woff2?)$).*)',
    '/diagrams/:path*',
    '/book/:path*',
  ],
};
