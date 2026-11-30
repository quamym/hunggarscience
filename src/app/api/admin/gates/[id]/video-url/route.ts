import { NextRequest, NextResponse } from 'next/server';
import { requireShifu } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createPresignedGetUrl } from '@/lib/r2';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireShifu();
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const admin = getSupabaseAdmin();
  const { data: sub } = await admin
    .from('gate_submissions')
    .select('storage_key, purged_90d_at')
    .eq('id', id)
    .maybeSingle();

  if (!sub || !sub.storage_key || sub.purged_90d_at) {
    return NextResponse.json(
      { error: 'Video binary is unavailable or already purged after 90 days' },
      { status: 404 }
    );
  }

  const download = req.nextUrl.searchParams.get('download') === '1';
  const signedUrl = await createPresignedGetUrl({
    key: sub.storage_key,
    expiresInSeconds: 900,
    downloadFilename: download ? `qmma-gate-${id}.mp4` : undefined,
  });

  return NextResponse.json({ signedUrl, expiresInSeconds: 900 });
}
