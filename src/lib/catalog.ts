import type {
  AssetStatus,
  DrillCatalogItem,
  EngineRole,
  EngineType,
  GearItem,
  InjuryZone,
  PhaseIndex,
  SpaceTier,
  TrackId,
} from '@/engine/types';
import type { SupabaseClient } from '@supabase/supabase-js';

interface DbTechniqueRow {
  code: string;
  title: string;
  cns_phase: number;
  primary_engine: EngineType;
  engine_role: string;
  core_engine_group: number;
  min_space_tier: string;
  requires_gear: string[] | null;
  injury_contraindications: string[] | null;
  is_da_sam_sing: boolean;
  da_sam_sing_cycles: number;
  isometric_seconds_cap: number;
  has_spinal_flexion_crunch: boolean;
  base_duration_seconds: number;
  script_status: AssetStatus;
  reference_video_key: string | null;
  cantonese_term: string | null;
  cantonese_phonetic: string | null;
  hanzi: string | null;
  authorities: string[] | null;
  step_by_step_cues: unknown;
  lessons: {
    lesson_number: number;
    audio_overview_key: string | null;
    audio_timestamp_hint_sec: number | null;
    gates: { gate_number: number } | null;
    sash_tracks: { slug: string } | null;
  } | null;
}

function slugToTrackId(slug: string | undefined): TrackId {
  return slug === 'white-sash' ? 'VOL_2_WHITE_SASH' : 'VOL_1_NO_SASH';
}

export async function loadPublishedCatalog(
  supabase: SupabaseClient,
  unlockedTracks: TrackId[]
): Promise<DrillCatalogItem[]> {
  const { data, error } = await supabase
    .from('techniques')
    .select(
      `
      code,
      title,
      cns_phase,
      primary_engine,
      engine_role,
      core_engine_group,
      min_space_tier,
      requires_gear,
      injury_contraindications,
      is_da_sam_sing,
      da_sam_sing_cycles,
      isometric_seconds_cap,
      has_spinal_flexion_crunch,
      base_duration_seconds,
      script_status,
      reference_video_key,
      cantonese_term,
      cantonese_phonetic,
      hanzi,
      authorities,
      step_by_step_cues,
      lessons!inner (
        lesson_number,
        audio_overview_key,
        audio_timestamp_hint_sec,
        status,
        gates!inner ( gate_number ),
        sash_tracks!inner ( slug )
      )
    `
    )
    .eq('status', 'PUBLISHED')
    .eq('lessons.status', 'PUBLISHED');

  if (error || !data) {
    return [];
  }

  const allowedSet = new Set<TrackId>(unlockedTracks);
  const rows = data as unknown as DbTechniqueRow[];

  return rows
    .map((row): DrillCatalogItem | null => {
      const trackId = slugToTrackId(row.lessons?.sash_tracks?.slug);
      if (!allowedSet.has(trackId)) {
        return null;
      }

      const gateNum = Math.min(5, Math.max(1, row.lessons?.gates?.gate_number ?? 1)) as
        | 1
        | 2
        | 3
        | 4
        | 5;
      const cues = Array.isArray(row.step_by_step_cues)
        ? row.step_by_step_cues.map((c) => String(c))
        : [];
      const overviewId = row.lessons?.audio_overview_key || 'AUDIO_01';

      return {
        techniqueId: row.code,
        trackId,
        gateNumber: gateNum,
        lessonNumber: row.lessons?.lesson_number ?? 1,
        title: row.title,
        phaseIndex: Math.min(7, Math.max(1, row.cns_phase)) as PhaseIndex,
        primaryEngine: row.primary_engine,
        engineRole: (row.engine_role || 'lower_footwork') as EngineRole,
        coreEngineGroup: row.core_engine_group || 1,
        minSpaceTier: (row.min_space_tier || 'TIGHT') as SpaceTier,
        requiredGear: (row.requires_gear?.length ? row.requires_gear : ['NONE']) as GearItem[],
        contraindicatedInjuries: (row.injury_contraindications ?? []) as InjuryZone[],
        isDaSamSing: row.is_da_sam_sing,
        defaultDaSamSingCycles: row.da_sam_sing_cycles,
        isometricSeconds: row.isometric_seconds_cap,
        spinalFlexionCrunch: row.has_spinal_flexion_crunch,
        baseDurationSeconds: row.base_duration_seconds || 180,
        assetStatus: row.script_status,
        videoUrl: row.reference_video_key,
        audioRef: {
          overviewId,
          startSec: row.lessons?.audio_timestamp_hint_sec ?? 0,
          label: `${row.code} Audio Overview`,
        },
        cueSummary: cues,
        cantoneseTerm: row.cantonese_term ?? undefined,
        cantonesePhonetic: row.cantonese_phonetic ?? undefined,
        hanzi: row.hanzi ?? undefined,
        authorities: row.authorities ?? undefined,
      };
    })
    .filter((item): item is DrillCatalogItem => item !== null);
}
