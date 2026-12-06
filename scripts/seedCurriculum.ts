import { createHash, createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';

interface SeedEnv {
  supabaseUrl: string;
  supabaseServiceKey: string;
  r2AccountId?: string;
  r2AccessKeyId?: string;
  r2SecretAccessKey?: string;
  r2BucketName?: string;
  dryRun: boolean;
}

function readEnv(argv: string[]): SeedEnv {
  const dryRun = argv.includes('--dry-run');
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

  if (!dryRun && (!supabaseUrl || !supabaseServiceKey)) {
    throw new Error(
      'Missing SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Pass --dry-run to validate seed data without network writes.',
    );
  }

  return {
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabaseServiceKey,
    r2AccountId: process.env.R2_ACCOUNT_ID,
    r2AccessKeyId: process.env.R2_ACCESS_KEY_ID,
    r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    r2BucketName: process.env.R2_BUCKET_NAME ?? 'qmma-media-prod',
    dryRun,
  };
}

async function supabaseUpsert<T extends Record<string, unknown>>(
  env: SeedEnv,
  table: string,
  rows: unknown[],
  onConflict: string,
): Promise<T[]> {
  const url = `${env.supabaseUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.supabaseServiceKey,
      Authorization: `Bearer ${env.supabaseServiceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(rows),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase upsert failed on ${table} (${res.status}): ${body}`);
  }
  return (await res.json()) as T[];
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

async function uploadR2IfPresent(
  env: SeedEnv,
  objectKey: string,
  localFilePath: string,
  contentType: string,
): Promise<'UPLOADED' | 'SKIPPED_NO_LOCAL_FILE' | 'SKIPPED_NO_R2_CREDS'> {
  if (!existsSync(localFilePath)) {
    return 'SKIPPED_NO_LOCAL_FILE';
  }
  if (!env.r2AccountId || !env.r2AccessKeyId || !env.r2SecretAccessKey || !env.r2BucketName) {
    return 'SKIPPED_NO_R2_CREDS';
  }

  const payload = readFileSync(localFilePath);
  const payloadHash = sha256Hex(payload);
  const host = `${env.r2AccountId}.r2.cloudflarestorage.com`;
  const endpoint = `https://${host}/${env.r2BucketName}/${objectKey}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    `/${env.r2BucketName}/${objectKey}`,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${env.r2SecretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authHeader =
    `AWS4-HMAC-SHA256 Credential=${env.r2AccessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authHeader,
    },
    body: payload,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`R2 upload failed for ${objectKey} (${res.status}): ${text}`);
  }
  return 'UPLOADED';
}

export async function runSeedCurriculum(argv: string[] = process.argv.slice(2)): Promise<void> {
  const env = readEnv(argv);
  const bundle = loadVol1SeedBundle();

  if (env.dryRun) {
    console.log(
      `[DRY-RUN] Verified Vol 1 seed: track=${bundle.manifest.track.slug}, ` +
        `gates=${bundle.manifest.gates.length}, lessons=${bundle.manifest.lessons.length}, ` +
        `techniques=${bundle.techniques.length}, tributes=${bundle.scientistTributes.length}, ` +
        `audio=${bundle.audioOverviews.overviews.length} ` +
        `(${bundle.audioOverviews.total_duration_formatted})`,
    );
    return;
  }

  // 1. Upsert sash_tracks
  const trackRows = await supabaseUpsert<{ id: string; slug: string }>(
    env,
    'sash_tracks',
    [
      {
        slug: bundle.manifest.track.slug,
        title: bundle.manifest.track.title,
        sort_order: bundle.manifest.track.sort_order,
        roadmap_summary: bundle.manifest.track.roadmap_summary,
        requires_adult_age: bundle.manifest.track.requires_adult_age,
        status: bundle.manifest.track.status,
        published_at: new Date().toISOString(),
      },
    ],
    'slug',
  );
  const trackUuid = trackRows[0]?.id;
  if (!trackUuid) {
    throw new Error('Failed to resolve track UUID after sash_tracks upsert.');
  }

  // 2. Upsert gates
  const gateRows = await supabaseUpsert<{ id: string; gate_number: number }>(
    env,
    'gates',
    bundle.manifest.gates.map((g) => ({
      track_id: trackUuid,
      gate_number: g.gate_number,
      title: g.title,
      unlock_after_lesson_number: g.unlock_after_lesson_number,
      status: g.status,
    })),
    'track_id,gate_number',
  );
  const gateIdByNumber = new Map<number, string>();
  for (const g of gateRows) {
    gateIdByNumber.set(g.gate_number, g.id);
  }

  // 3. Upsert lessons
  const versionId = bundle.manifest.curriculum_version_id;
  const lessonRows = await supabaseUpsert<{ id: string; lesson_number: number }>(
    env,
    'lessons',
    bundle.manifest.lessons.map((l) => {
      const gateId = gateIdByNumber.get(l.gate_number);
      if (!gateId) {
        throw new Error(`Missing gate UUID for gate_number=${l.gate_number}`);
      }
      return {
        track_id: trackUuid,
        gate_id: gateId,
        lesson_number: l.lesson_number,
        title: l.title,
        curriculum_version_id: versionId,
        status: 'PUBLISHED',
        philosophy_note: l.philosophy_note,
        scientist_tribute: l.scientist_tribute,
        audio_overview_key: l.audio_overview_key,
        audio_timestamp_hint_sec: l.audio_timestamp_hint_sec,
      };
    }),
    'track_id,lesson_number,curriculum_version_id',
  );
  const lessonIdByNumber = new Map<number, string>();
  for (const l of lessonRows) {
    lessonIdByNumber.set(l.lesson_number, l.id);
  }

  // 4. Upsert techniques (NS-01..NS-36)
  await supabaseUpsert(
    env,
    'techniques',
    bundle.techniques.map((t) => {
      const lessonId = lessonIdByNumber.get(t.lessonNumber);
      if (!lessonId) {
        throw new Error(`Missing lesson UUID for lessonNumber=${t.lessonNumber} (${t.techniqueId})`);
      }
      return {
        lesson_id: lessonId,
        code: t.techniqueId,
        title: t.title,
        curriculum_version_id: versionId,
        status: 'PUBLISHED',
        cns_phase: t.phaseIndex,
        primary_engine: t.primaryEngine,
        engine_role: t.engineRole,
        core_engine_group: t.coreEngineGroup,
        is_da_sam_sing: t.isDaSamSing,
        da_sam_sing_cycles: t.defaultDaSamSingCycles,
        isometric_seconds_cap: t.isometricSeconds,
        base_duration_seconds: t.baseDurationSeconds,
        has_spinal_flexion_crunch: t.spinalFlexionCrunch,
        requires_gear: t.requiredGear,
        min_space_tier: t.minSpaceTier,
        injury_contraindications: t.contraindicatedInjuries,
        cantonese_term: t.cantoneseTerm ?? null,
        cantonese_phonetic: t.cantonesePhonetic ?? null,
        hanzi: t.hanzi ?? null,
        authorities: t.authorities ?? [],
        step_by_step_cues: t.cueSummary,
        script_status: t.assetStatus,
        reference_video_key: t.videoUrl,
      };
    }),
    'code,curriculum_version_id',
  );

  // 5. Sync local NotebookLM audio files (if present) to Cloudflare R2
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const audioDir = resolve(scriptDir, '../seed/vol-1-no-sash/audio-files');
  for (const overview of bundle.audioOverviews.overviews) {
    const fileName = overview.r2_object_key.split('/').pop() ?? `${overview.overview_id}.mp3`;
    const localPath = resolve(audioDir, fileName);
    const status = await uploadR2IfPresent(env, overview.r2_object_key, localPath, 'audio/mpeg');
    console.log(`R2 [${overview.overview_id}] ${overview.r2_object_key}: ${status}`);
  }

  // 6. Sync local Welcome Tour video (if present) to Cloudflare R2
  const videoDir = resolve(scriptDir, '../seed/vol-1-no-sash/video-files');
  const welcomeVideoPath = resolve(videoDir, 'qmma-welcome-intro.mp4');
  const welcomeVideoStatus = await uploadR2IfPresent(
    env,
    'video/vol-1/qmma-welcome-intro.mp4',
    welcomeVideoPath,
    'video/mp4',
  );
  console.log(`R2 [WELCOME_VIDEO] video/vol-1/qmma-welcome-intro.mp4: ${welcomeVideoStatus}`);

  console.log('Seed sync completed cleanly.');
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runSeedCurriculum().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
