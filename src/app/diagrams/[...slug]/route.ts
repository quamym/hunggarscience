import { NextRequest } from 'next/server';
import { serveProtectedMedia } from '@/lib/protectedMediaRoute';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  return serveProtectedMedia('diagrams', context.params);
}
