export interface BiomechDiagramEntry {
  code: string;
  bundlePath: '/diagrams/vol-1/ns01-ns06.html' | '/diagrams/vol-1/ns07-ns16.html' | '/diagrams/vol-1/ns17-ns36.html';
  category:
    | 'Stances & Guard (01–06)'
    | 'Footwork & Strikes (07–16)'
    | 'Bridges & Kicks (17–21)'
    | 'Prep & Breakfalls (22–26)'
    | 'Haptics & Pad Engines (27–31)'
    | 'Taolu, Bones & Recovery (32–36)';
}

function bundleForCode(code: string): BiomechDiagramEntry['bundlePath'] | null {
  const match = /^NS-(\d{2})$/.exec(code.trim().toUpperCase());
  if (!match) return null;
  const num = Number(match[1]);
  if (num >= 1 && num <= 6) return '/diagrams/vol-1/ns01-ns06.html';
  if (num >= 7 && num <= 16) return '/diagrams/vol-1/ns07-ns16.html';
  if (num >= 17 && num <= 36) return '/diagrams/vol-1/ns17-ns36.html';
  return null;
}

export function getBiomechDiagramUrl(code: string): string | null {
  const norm = code.trim().toUpperCase();
  const bundle = bundleForCode(norm);
  if (!bundle) return null;
  return `${bundle}?tech=${encodeURIComponent(norm)}`;
}

export const VOL1_DIAGRAM_INDEX: Record<string, BiomechDiagramEntry> = {
  'NS-01': { code: 'NS-01', bundlePath: '/diagrams/vol-1/ns01-ns06.html', category: 'Stances & Guard (01–06)' },
  'NS-02': { code: 'NS-02', bundlePath: '/diagrams/vol-1/ns01-ns06.html', category: 'Stances & Guard (01–06)' },
  'NS-03': { code: 'NS-03', bundlePath: '/diagrams/vol-1/ns01-ns06.html', category: 'Stances & Guard (01–06)' },
  'NS-04': { code: 'NS-04', bundlePath: '/diagrams/vol-1/ns01-ns06.html', category: 'Stances & Guard (01–06)' },
  'NS-05': { code: 'NS-05', bundlePath: '/diagrams/vol-1/ns01-ns06.html', category: 'Stances & Guard (01–06)' },
  'NS-06': { code: 'NS-06', bundlePath: '/diagrams/vol-1/ns01-ns06.html', category: 'Stances & Guard (01–06)' },
  'NS-07': { code: 'NS-07', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-08': { code: 'NS-08', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-09': { code: 'NS-09', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-10': { code: 'NS-10', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-11': { code: 'NS-11', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-12': { code: 'NS-12', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-13': { code: 'NS-13', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-14': { code: 'NS-14', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-15': { code: 'NS-15', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-16': { code: 'NS-16', bundlePath: '/diagrams/vol-1/ns07-ns16.html', category: 'Footwork & Strikes (07–16)' },
  'NS-17': { code: 'NS-17', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Bridges & Kicks (17–21)' },
  'NS-18': { code: 'NS-18', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Bridges & Kicks (17–21)' },
  'NS-19': { code: 'NS-19', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Bridges & Kicks (17–21)' },
  'NS-20': { code: 'NS-20', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Bridges & Kicks (17–21)' },
  'NS-21': { code: 'NS-21', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Bridges & Kicks (17–21)' },
  'NS-22': { code: 'NS-22', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Prep & Breakfalls (22–26)' },
  'NS-23': { code: 'NS-23', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Prep & Breakfalls (22–26)' },
  'NS-24': { code: 'NS-24', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Prep & Breakfalls (22–26)' },
  'NS-25': { code: 'NS-25', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Prep & Breakfalls (22–26)' },
  'NS-26': { code: 'NS-26', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Prep & Breakfalls (22–26)' },
  'NS-27': { code: 'NS-27', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Haptics & Pad Engines (27–31)' },
  'NS-28': { code: 'NS-28', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Haptics & Pad Engines (27–31)' },
  'NS-29': { code: 'NS-29', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Haptics & Pad Engines (27–31)' },
  'NS-30': { code: 'NS-30', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Haptics & Pad Engines (27–31)' },
  'NS-31': { code: 'NS-31', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Haptics & Pad Engines (27–31)' },
  'NS-32': { code: 'NS-32', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Taolu, Bones & Recovery (32–36)' },
  'NS-33': { code: 'NS-33', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Taolu, Bones & Recovery (32–36)' },
  'NS-34': { code: 'NS-34', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Taolu, Bones & Recovery (32–36)' },
  'NS-35': { code: 'NS-35', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Taolu, Bones & Recovery (32–36)' },
  'NS-36': { code: 'NS-36', bundlePath: '/diagrams/vol-1/ns17-ns36.html', category: 'Taolu, Bones & Recovery (32–36)' },
};
