import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedProfile } from '@/lib/guards';
import { createPresignedGetUrl } from '@/lib/r2';

const AUDIO_TRACK_ALLOWLIST: Record<string, string> = {
  AUDIO_01: 'audio/vol-1/ep01-ch1-foundations.mp3',
  AUDIO_02: 'audio/vol-1/ep02-ch2-stances-strikes.mp3',
  AUDIO_03: 'audio/vol-1/ep03-ch3-mobility-ukemi.mp3',
  AUDIO_04: 'audio/vol-1/ep04-ch4-conditioning-core.mp3',
  AUDIO_05: 'audio/vol-1/ep05-ch5-bridges-haptics.mp3',
  AUDIO_06: 'audio/vol-1/ep06-ch6-lau-gar-kuen.mp3',
  AUDIO_07: 'audio/vol-1/ep07-ch7-cns-clock-roadmap.mp3',
  AUDIO_08: 'audio/vol-1/ep08-ch8-legacy-retired-replaced.mp3',
  AUDIO_09: 'audio/vol-1/ep09-ch9-off-mat-health-sleep-brain.mp3',
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ trackKey: string }> }
) {
  try {
    const { user, authId } = await getAuthenticatedProfile();
    if (!authId || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (user.account_status !== 'ACTIVE' && user.account_status !== 'PAUSED') {
      return NextResponse.json({ error: 'Onboarding waivers required' }, { status: 403 });
    }

    const { trackKey } = await context.params;
    const r2Key = AUDIO_TRACK_ALLOWLIST[trackKey];
    if (!r2Key) {
      return NextResponse.json({ error: 'Unknown audio track' }, { status: 404 });
    }

    const signedUrl = await createPresignedGetUrl({
      key: r2Key,
      expiresInSeconds: 900,
    });

    return NextResponse.json({
      trackKey,
      signedUrl,
      expiresInSeconds: 900,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
