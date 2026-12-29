import { cookies } from 'next/headers';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createBoundedSupabaseFetch, SERVER_AUTH_TIMEOUT_MS } from '@/lib/supabaseFetch';

export async function createSupabaseServerClient(options?: { timeoutMs?: number }) {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  const bounded = createBoundedSupabaseFetch({
    timeoutMs: options?.timeoutMs ?? SERVER_AUTH_TIMEOUT_MS,
    maxConsecutiveFailures: 2,
  });

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Component read-only cookie store — safe to ignore during SSR reads
        }
      },
    },
    global: {
      fetch: bounded.fetch,
    },
  });
}
