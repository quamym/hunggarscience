import { NextResponse } from 'next/server';
import { getAuthenticatedProfile } from '@/lib/guards';
import { resolveWelcomeMedia } from '@/lib/welcomeMedia';

export async function GET() {
  try {
    const { user, authId } = await getAuthenticatedProfile();
    if (!authId || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (user.account_status !== 'ACTIVE' && user.account_status !== 'PAUSED') {
      return NextResponse.json({ error: 'Onboarding waivers required' }, { status: 403 });
    }

    const media = await resolveWelcomeMedia();
    return NextResponse.json(media);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
