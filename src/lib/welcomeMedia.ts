import { createPresignedGetUrl, headObject } from '@/lib/r2';

export const WELCOME_VIDEO_KEY = 'video/vol-1/qmma-welcome-intro.mp4';
export const WELCOME_AUDIO_KEY = 'audio/vol-1/welcome-intro.mp3';
export const WELCOME_MEDIA_TTL_SECONDS = 900;

export type WelcomeMediaPayload =
  | { mediaType: 'video'; signedUrl: string; expiresInSeconds: number }
  | { mediaType: 'audio'; signedUrl: string; expiresInSeconds: number }
  | { mediaType: 'none'; signedUrl: null };

export async function resolveWelcomeMedia(): Promise<WelcomeMediaPayload> {
  if (
    !process.env.R2_ACCOUNT_ID ||
    !process.env.R2_ACCESS_KEY_ID ||
    !process.env.R2_SECRET_ACCESS_KEY
  ) {
    return { mediaType: 'none', signedUrl: null };
  }

  const videoHead = await headObject(WELCOME_VIDEO_KEY);
  if (videoHead.exists) {
    const signedUrl = await createPresignedGetUrl({
      key: WELCOME_VIDEO_KEY,
      expiresInSeconds: WELCOME_MEDIA_TTL_SECONDS,
    });
    return {
      mediaType: 'video',
      signedUrl,
      expiresInSeconds: WELCOME_MEDIA_TTL_SECONDS,
    };
  }

  const audioHead = await headObject(WELCOME_AUDIO_KEY);
  if (audioHead.exists) {
    const signedUrl = await createPresignedGetUrl({
      key: WELCOME_AUDIO_KEY,
      expiresInSeconds: WELCOME_MEDIA_TTL_SECONDS,
    });
    return {
      mediaType: 'audio',
      signedUrl,
      expiresInSeconds: WELCOME_MEDIA_TTL_SECONDS,
    };
  }

  return { mediaType: 'none', signedUrl: null };
}
