import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const MAX_GATE_VIDEO_BYTES = 262_144_000; // 250 MiB
export const MAX_GATE_VIDEO_SECONDS = 180; // 3 minutes
export const ALLOWED_GATE_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const;

let cachedR2: S3Client | null = null;

function getR2Client(): { client: S3Client; bucket: string } {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME || 'qmma-media-prod';

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Missing R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, or R2_SECRET_ACCESS_KEY');
  }

  if (!cachedR2) {
    cachedR2 = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return { client: cachedR2, bucket };
}

export async function createPresignedPutUrl(params: {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
}): Promise<string> {
  if (params.contentLength <= 0 || params.contentLength > MAX_GATE_VIDEO_BYTES) {
    throw new Error('Invalid file size for presigned upload');
  }

  const { client, bucket } = getR2Client();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });

  return getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 300, // 5 min default
  });
}

export async function createPresignedGetUrl(params: {
  key: string;
  expiresInSeconds?: number;
  downloadFilename?: string;
}): Promise<string> {
  const { client, bucket } = getR2Client();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: params.key,
    ResponseContentDisposition: params.downloadFilename
      ? `attachment; filename="${params.downloadFilename.replace(/"/g, '')}"`
      : 'inline',
  });

  return getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 900, // 15 min max TTL
  });
}

export async function headObject(key: string): Promise<{
  exists: boolean;
  contentLength: number;
  contentType: string | null;
}> {
  const { client, bucket } = getR2Client();
  try {
    const res = await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
    return {
      exists: true,
      contentLength: res.ContentLength ?? 0,
      contentType: res.ContentType ?? null,
    };
  } catch (err: unknown) {
    const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    if (status === 404) {
      return { exists: false, contentLength: 0, contentType: null };
    }
    throw err;
  }
}

export async function deleteObject(key: string): Promise<void> {
  const { client, bucket } = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
}
