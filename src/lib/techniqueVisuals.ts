export interface TechniqueVisualEntry {
  code: string;
  imageSrc: string;
  caption: string;
  bookTabId: string;
}

export interface PhaseVisualEntry {
  phaseIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  imageSrc: string;
  title: string;
  subtitle: string;
  bookTabId: string;
}

export const PHASE_VISUALS: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, PhaseVisualEntry> = {
  1: {
    phaseIndex: 1,
    imageSrc: '/diagrams/phases/phase-1.webp',
    title: 'Phase 1 · Salute, Joint CARs & Ukemi Warm-Up',
    subtitle: 'Bao Quan Li alignment, synovial CARs joint priming & breakfall readiness',
    bookTabId: 't.cty6eou09nbv',
  },
  2: {
    phaseIndex: 2,
    imageSrc: '/diagrams/phases/phase-2.webp',
    title: 'Phase 2 · Rooted Stances & Spatial Footwork',
    subtitle: '3-Point Foot Tripod, spiral torque & constant-ceiling glide mechanics',
    bookTabId: 't.51o4axcyiqn',
  },
  3: {
    phaseIndex: 3,
    imageSrc: '/diagrams/phases/phase-3.webp',
    title: 'Phase 3 · Ballistic Strikes, Bridges & Southern Kicks',
    subtitle: 'Kinetic summation punches, 20-inch centerline bridge frames & low kicks',
    bookTabId: 't.4vn66in5mtzb',
  },
  4: {
    phaseIndex: 4,
    imageSrc: '/diagrams/phases/phase-4.webp',
    title: 'Phase 4 · Haptics, Pad Engines & 4-Gate Intercepts',
    subtitle: 'Say Fong Kiu Sau tactile sensitivity & 4-quadrant adaptive responses',
    bookTabId: 't.1n9ac6ma6r2p',
  },
  5: {
    phaseIndex: 5,
    imageSrc: '/diagrams/phases/phase-5.webp',
    title: 'Phase 5 · Classical Taolu — Lau Gar Kuen',
    subtitle: 'Sequential form chunks, compass orientation & broken-rhythm snap',
    bookTabId: 't.24l2er726lql',
  },
  6: {
    phaseIndex: 6,
    imageSrc: '/diagrams/phases/phase-6.webp',
    title: 'Phase 6 · Osteogenic Bone Prep & Spine-Safe Core Armor',
    subtitle: 'Rubin <=48-cycle Da Sam Sing forearm belly conditioning & 0-crunch McGill core',
    bookTabId: 't.lpmwpnf2s41b',
  },
  7: {
    phaseIndex: 7,
    imageSrc: '/diagrams/phases/phase-7.webp',
    title: 'Phase 7 · Warm PNF CRAC & 1:2 Vagal Recovery',
    subtitle: '90/90 & hinged hamstring PNF relaxation + 4s:8s physiological sigh',
    bookTabId: 't.9oovm96r5yx',
  },
};

export const TECHNIQUE_VISUALS: Record<string, TechniqueVisualEntry> = {
  'NS-01': {
    code: 'NS-01',
    imageSrc: '/book/vol-1/kix-cfn6235dosff.webp',
    caption: 'Bao Quan Li axial alignment & 3-Point Foot Tripod',
    bookTabId: 't.cty6eou09nbv',
  },
  'NS-02': {
    code: 'NS-02',
    imageSrc: '/book/vol-1/kix-qb9cildf4bt1.webp',
    caption: 'Four-Gate Ready Guard & Jee Ng Sin centerline',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-03': {
    code: 'NS-03',
    imageSrc: '/book/vol-1/kix-8in9or3brlbf.webp',
    caption: 'Sei Ping Ma Horse Stance knee tracking & tripod base',
    bookTabId: 't.51o4axcyiqn',
  },
  'NS-04': {
    code: 'NS-04',
    imageSrc: '/book/vol-1/kix-pqwdhvz9iyky.webp',
    caption: 'Jee Ng Ma 60/40 Bow Stance vertical lead shin',
    bookTabId: 't.51o4axcyiqn',
  },
  'NS-05': {
    code: 'NS-05',
    imageSrc: '/book/vol-1/kix-g25tiznnbw6r.webp',
    caption: 'Ding Ji Ma 85/15 Cat Stance unweighting coil',
    bookTabId: 't.51o4axcyiqn',
  },
  'NS-06': {
    code: 'NS-06',
    imageSrc: '/book/vol-1/kix-r9xmjcrvtw6y.webp',
    caption: 'Dok Lap Ma Golden Rooster balance & knee shield',
    bookTabId: 't.51o4axcyiqn',
  },
  'NS-07': {
    code: 'NS-07',
    imageSrc: '/book/vol-1/kix-da8v1imyirqo.webp',
    caption: 'Chun Tui Bo constant-ceiling linear push-step glide',
    bookTabId: 't.hit9oos87ewg',
  },
  'NS-08': {
    code: 'NS-08',
    imageSrc: '/book/vol-1/kix-qr9bxojuezsa.webp',
    caption: '45° C-Step arcing outside attacker centerline',
    bookTabId: 't.hit9oos87ewg',
  },
  'NS-09': {
    code: 'NS-09',
    imageSrc: '/book/vol-1/kix-2bymdh61dcx.webp',
    caption: 'Quiet-Eye lead & 1 mm ball-of-foot pivot sequence',
    bookTabId: 't.hit9oos87ewg',
  },
  'NS-10': {
    code: 'NS-10',
    imageSrc: '/book/vol-1/kix-3vzpfmskkiah.webp',
    caption: 'Ping Choi 2nd/3rd knuckle horizontal corkscrew strike',
    bookTabId: 't.4vn66in5mtzb',
  },
  'NS-11': {
    code: 'NS-11',
    imageSrc: '/book/vol-1/kix-d7j42gx8xzwd.webp',
    caption: 'Chong Kuen supine rising-ramp drive punch',
    bookTabId: 't.4vn66in5mtzb',
  },
  'NS-12': {
    code: 'NS-12',
    imageSrc: '/book/vol-1/kix-rgh4owhmk75b.webp',
    caption: 'Yat Ji Kuen vertical Sun-Fist centerline wedge',
    bookTabId: 't.4vn66in5mtzb',
  },
  'NS-13': {
    code: 'NS-13',
    imageSrc: '/book/vol-1/kix-glhej7j1sbe.webp',
    caption: 'Fu Jow 75°–80° carpal-heel strike & clamp grip',
    bookTabId: 't.4vn66in5mtzb',
  },
  'NS-14': {
    code: 'NS-14',
    imageSrc: '/book/vol-1/kix-bz189q6as16c.webp',
    caption: 'Mook Sau upper-outside gate 20-inch bridge wedge',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-15': {
    code: 'NS-15',
    imageSrc: '/book/vol-1/kix-f1tc6hepf78u.webp',
    caption: 'Long Sau lower-gate scooping hip-drop wave bridge',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-16': {
    code: 'NS-16',
    imageSrc: '/book/vol-1/kix-f1tc6hepf78u.webp',
    caption: 'Fan Sau Gin Sau back-wrist clear to ulnar chop',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-17': {
    code: 'NS-17',
    imageSrc: '/book/vol-1/kix-bz189q6as16c.webp',
    caption: 'Pak Sau upper-inside gate 6-inch checking slap',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-18': {
    code: 'NS-18',
    imageSrc: '/book/vol-1/kix-kv7momq1xilo.webp',
    caption: 'Ga Kiu 45° overhead gable-roof bridge frame',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-19': {
    code: 'NS-19',
    imageSrc: '/book/vol-1/kix-kv7momq1xilo.webp',
    caption: 'Sap Sau 0.2s bilateral X-truss scissor intercept',
    bookTabId: 't.gkmz1dmiysnk',
  },
  'NS-20': {
    code: 'NS-20',
    imageSrc: '/book/vol-1/kix-m6g1j0dybioy.webp',
    caption: 'Jik Tek ~30° ball-of-foot snap & calcaneal thrust',
    bookTabId: 't.xwj6klitqf',
  },
  'NS-21': {
    code: 'NS-21',
    imageSrc: '/book/vol-1/kix-4343ljpfikk6.webp',
    caption: 'Chai Tek 45° oblique stopping stomp mechanics',
    bookTabId: 't.xwj6klitqf',
  },
  'NS-22': {
    code: 'NS-22',
    imageSrc: '/book/vol-1/kix-y4vccbc7t7uh.webp',
    caption: 'Controlled Articular Rotations & synovial joint prep',
    bookTabId: 't.9oovm96r5yx',
  },
  'NS-23': {
    code: 'NS-23',
    imageSrc: '/book/vol-1/kix-duszmas790oh.webp',
    caption: 'Seated 90/90 hip CRAC & active Cossack prying',
    bookTabId: 't.9oovm96r5yx',
  },
  'NS-24': {
    code: 'NS-24',
    imageSrc: '/book/vol-1/kix-1jlou6pdz3mi.webp',
    caption: 'Hinged hamstring PNF (CRAC) neutral-spine release',
    bookTabId: 't.9oovm96r5yx',
  },
  'NS-25': {
    code: 'NS-25',
    imageSrc: '/book/vol-1/kix-t2bmmqvkq0x3.webp',
    caption: 'Dit Da Sau San 4-direction breakfall dispersion',
    bookTabId: 't.kx5qic3yv4t3',
  },
  'NS-26': {
    code: 'NS-26',
    imageSrc: '/book/vol-1/kix-hwdgcn7hzb5m.webp',
    caption: 'Qi Shen 3-point technical stand-up & base exit',
    bookTabId: 't.kx5qic3yv4t3',
  },
  'NS-27': {
    code: 'NS-27',
    imageSrc: '/book/vol-1/kix-65cr3gwecn1v.webp',
    caption: 'Say Fong Kiu Sau 4-gate revolving-door pivots',
    bookTabId: 't.1n9ac6ma6r2p',
  },
  'NS-28': {
    code: 'NS-28',
    imageSrc: '/book/vol-1/kix-hostsusbr4o2.webp',
    caption: '4-beat linear fist-to-kick combo & pad rhythm',
    bookTabId: 't.xwj6klitqf',
  },
  'NS-29': {
    code: 'NS-29',
    imageSrc: '/book/vol-1/kix-hostsusbr4o2.webp',
    caption: '45° C-Step offline tiger-claw & stomp combo',
    bookTabId: 't.xwj6klitqf',
  },
  'NS-30': {
    code: 'NS-30',
    imageSrc: '/book/vol-1/kix-f7p2wgviync0.webp',
    caption: '4-quadrant variable intercept sensitivity matrix',
    bookTabId: 't.1n9ac6ma6r2p',
  },
  'NS-31': {
    code: 'NS-31',
    imageSrc: '/book/vol-1/kix-she45z1vu95c.webp',
    caption: 'Quiet Eye perceptual speed & helmet cover reflex',
    bookTabId: 't.fboq13hrzouj',
  },
  'NS-32': {
    code: 'NS-32',
    imageSrc: '/book/vol-1/kix-bbertwj13jxo.webp',
    caption: 'Lau Gar Kuen Section 1–3 form sequence & coil',
    bookTabId: 't.24l2er726lql',
  },
  'NS-33': {
    code: 'NS-33',
    imageSrc: '/book/vol-1/kix-pgerq17z1vsz.webp',
    caption: 'Da Sam Sing muscular forearm targets & 90s reset',
    bookTabId: 't.z41yvcrd4ks3',
  },
  'NS-34': {
    code: 'NS-34',
    imageSrc: '/book/vol-1/kix-7l62fik1qj54.webp',
    caption: 'Heavy bag 50 ms gunshot crack & rooted transfer',
    bookTabId: 't.4vn66in5mtzb',
  },
  'NS-35': {
    code: 'NS-35',
    imageSrc: '/book/vol-1/kix-ckqg7s8hboic.webp',
    caption: '2-knuckle wrist-column plank & McGill spine armor',
    bookTabId: 't.lpmwpnf2s41b',
  },
  'NS-36': {
    code: 'NS-36',
    imageSrc: '/book/vol-1/kix-ayogcxrbq8aj.webp',
    caption: '1:2 physiological sigh & parasympathetic scan',
    bookTabId: 't.z41yvcrd4ks3',
  },
};

export function getTechniqueVisual(code: string): TechniqueVisualEntry | null {
  return TECHNIQUE_VISUALS[code.trim().toUpperCase()] ?? null;
}

export function getPhaseVisual(phaseIndex: number): PhaseVisualEntry | null {
  if (phaseIndex >= 1 && phaseIndex <= 7) {
    return PHASE_VISUALS[phaseIndex as 1 | 2 | 3 | 4 | 5 | 6 | 7];
  }
  return null;
}
