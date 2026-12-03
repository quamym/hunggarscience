'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpen, Dumbbell, LogOut, MessageSquare, ShieldCheck, Users, Video } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import AudioMiniPlayer from '@/components/AudioMiniPlayer';

interface NavShellProps {
  displayName: string;
  role: 'ADMIN_SHIFU' | 'STUDENT';
  sashLabel?: string;
  children: React.ReactNode;
}

export default function NavShell({
  displayName,
  role,
  sashLabel = 'No Sash',
  children,
}: NavShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push('/login');
  }

  const studentLinks = [
    { href: '/app/today', label: 'Today', icon: Dumbbell },
    { href: '/app/curriculum', label: 'Curriculum', icon: BookOpen },
    { href: '/app/ask', label: 'Ask Shifu', icon: MessageSquare },
  ];

  const adminLinks = [
    { href: '/admin/queue', label: 'Gate Queue', icon: Video },
    { href: '/admin/users', label: 'Users & Invites', icon: Users },
  ];

  return (
    <div className="min-h-screen bg-xuan pb-24 text-sumi">
      <header className="sticky top-0 z-30 border-b border-inkborder bg-xuan-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href={role === 'ADMIN_SHIFU' ? '/admin/queue' : '/app/today'} className="flex items-center gap-3">
            <img
              src="/brand/tiger-crane-seal.png"
              alt="QMMA Tiger & Crane Seal"
              className="h-9 w-9 rounded-full border border-inkborder object-cover"
            />
            <div>
              <p className="font-serif text-base font-bold leading-tight text-sumi">
                QMMA Hung Gar
              </p>
              <p className="text-xs text-sumi-muted">
                {role === 'ADMIN_SHIFU' ? 'Shifu Console' : sashLabel}
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-2">
            {studentLinks.map(({ href, label, icon: Icon }) => {
              const active = pathname?.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-cinnabar text-xuan-card'
                      : 'text-sumi hover:bg-xuan'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{label}</span>
                </Link>
              );
            })}

            {role === 'ADMIN_SHIFU' &&
              adminLinks.map(({ href, label, icon: Icon }) => {
                const active = pathname?.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      active
                        ? 'bg-sumi text-xuan-card'
                        : 'border border-inkborder bg-xuan text-sumi hover:bg-inkborder/40'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="hidden sm:inline">{label}</span>
                  </Link>
                );
              })}

            <div className="hidden items-center gap-1.5 pl-2 text-xs text-sumi-muted md:flex">
              <ShieldCheck className="h-4 w-4 text-jade" />
              <span>{displayName}</span>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="inline-flex items-center rounded-lg border border-inkborder p-2 text-sumi-muted transition hover:bg-xuan hover:text-sumi"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>

      <AudioMiniPlayer />
    </div>
  );
}
