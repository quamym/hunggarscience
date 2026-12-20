import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-xuan px-4 py-12 text-sumi">
      <div className="qmma-card w-full max-w-md p-8 text-center">
        <img
          src="/brand/tiger-crane-seal.png"
          alt="QMMA Seal"
          className="mx-auto mb-4 h-16 w-16 rounded-full border border-inkborder"
        />
        <p className="font-mono text-xs font-bold uppercase tracking-wider text-cinnabar">
          404 · Page Not Found
        </p>
        <h1 className="mt-1 font-serif text-2xl font-bold text-sumi">Off the Training Floor</h1>
        <p className="mt-3 text-sm leading-relaxed text-sumi-muted">
          This portal URL does not exist or may have moved. If you followed an invite or
          parent/guardian link, ask Shifu for a fresh link.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Link href="/app/today" className="qmma-btn-primary w-full">
            Go to Today&apos;s Training
          </Link>
          <Link href="/login" className="qmma-btn-secondary w-full">
            Go to Portal Sign-In
          </Link>
        </div>
      </div>
    </div>
  );
}
