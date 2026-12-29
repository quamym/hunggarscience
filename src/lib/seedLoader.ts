import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AssetStatus, DrillCatalogItem } from '../engine/types.ts';

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  UNSCRIPTED: 'Audio Ready — Video Soon',
  SCRIPT_READY: 'Script Ready — Video Soon',
  RECORDED: 'Recorded — Processing',
  PUBLISHED: 'Video Published',
};

export function formatAssetStatusLabel(status: AssetStatus): string {
  return ASSET_STATUS_LABELS[status];
}

export interface GateSeed {
  gate_number: 1 | 2 | 3 | 4 | 5;
  title: string;
  unlock_after_lesson_number: number;
  lesson_range: [number, number];
  verification_check: string;
  status: 'PUBLISHED' | 'DRAFT';
}

export interface CoreBlockSeed {
  group_id: number;
  name: string;
  cns_phase: number;
  techniques: string[];
}

export interface LessonSeed {
  lesson_number: number;
  gate_number: 1 | 2 | 3 | 4 | 5;
  title: string;
  technique_codes: string[];
  philosophy_note: string;
  scientist_tribute: string;
  audio_overview_key: string;
  audio_timestamp_hint_sec: number;
}

export interface CurriculumManifest {
  curriculum_version_id: number;
  track: {
    trackId: string;
    slug: string;
    title: string;
    sort_order: number;
    roadmap_summary: string;
    requires_adult_age: boolean;
    status: 'PUBLISHED' | 'DRAFT';
    welcomeVideo?: string;
  };
  gates: GateSeed[];
  core_blocks: CoreBlockSeed[];
  lessons: LessonSeed[];
}

export interface AudioOverviewSeed {
  overview_id: string;
  chapter_number: number;
  title: string;
  r2_object_key: string;
  duration_seconds: number;
  duration_formatted: string;
  linked_techniques: string[];
  key_timestamps: Array<{ sec: number; topic: string }>;
}

export interface AudioOverviewsManifest {
  track_id: string;
  total_duration_seconds: number;
  total_duration_formatted: string;
  overviews: AudioOverviewSeed[];
}

export interface CantoneseGlossaryEntry {
  id: string;
  term: string;
  hanzi: string;
  jyutping: string;
  phonetic: string;
  literal_meaning: string;
  biomechanical_anchor: string;
  linked_techniques: string[];
}

export interface ScientistTributeEntry {
  scientist: string;
  domain: string;
  qmma_rule: string;
  linked_techniques: string[];
}

export interface SecondaryCitationEntry {
  surname: string;
  domain: string;
  linked_techniques: string[];
  tier: 'SECONDARY';
}

export interface Vol1SeedBundle {
  manifest: CurriculumManifest;
  techniques: DrillCatalogItem[];
  audioOverviews: AudioOverviewsManifest;
  cantoneseGlossary: CantoneseGlossaryEntry[];
  scientistTributes: ScientistTributeEntry[];
  secondaryCitations: SecondaryCitationEntry[];
}

function defaultSeedDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '../../seed/vol-1-no-sash');
}

function readJsonFile<T>(filePath: string): T {
  const raw = readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

export function loadVol1SeedBundle(seedDir: string = defaultSeedDir()): Vol1SeedBundle {
  const manifest = readJsonFile<CurriculumManifest>(
    resolve(seedDir, 'curriculum.manifest.json'),
  );
  const techniques = readJsonFile<DrillCatalogItem[]>(
    resolve(seedDir, 'techniques.ns01-ns36.json'),
  );
  const audioOverviews = readJsonFile<AudioOverviewsManifest>(
    resolve(seedDir, 'audio_overviews.json'),
  );
  const cantoneseGlossary = readJsonFile<CantoneseGlossaryEntry[]>(
    resolve(seedDir, 'cantonese_glossary.json'),
  );
  const scientistTributes = readJsonFile<ScientistTributeEntry[]>(
    resolve(seedDir, 'scientist_tributes.json'),
  );
  const secondaryCitations = readJsonFile<SecondaryCitationEntry[]>(
    resolve(seedDir, 'secondary_citations.json'),
  );

  return {
    manifest,
    techniques,
    audioOverviews,
    cantoneseGlossary,
    scientistTributes,
    secondaryCitations,
  };
}
