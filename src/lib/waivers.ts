export const CURRENT_WAIVER_VERSION = 'v1.0';
export const ALL_WAIVERS_MASK = 31; // 5 mandatory checkboxes: bits 0..4

export interface WaiverItem {
  bit: number;
  id: string;
  title: string;
  summary: string;
  fullText: string;
}

export const QMMA_WAIVER_BUNDLE: WaiverItem[] = [
  {
    bit: 1,
    id: 'assumption_of_risk',
    title: 'Assumption of Risk & Liability Waiver',
    summary:
      'Acknowledge physical risks of traditional Hung Gar stance work, isometric conditioning, and solo/partner practice.',
    fullText:
      'I understand that practicing Hung Gar Kung Fu involves strenuous physical exertion, deep stance loading, joint conditioning, and striking drills performed independently at home or in training spaces not supervised in person. I voluntarily assume all risks of injury or property damage and release Quam Mixed Martial Arts (QMMA) and Michael S. Quam from liability arising from participation, except where prohibited by law.',
  },
  {
    bit: 2,
    id: 'medical_disclaimer',
    title: 'Medical & Biological Readiness Disclaimer',
    summary:
      'Confirm medical fitness for exercise and understand QMMA curriculum helpers are educational, never medical advice.',
    fullText:
      'I confirm that I have no known medical condition preventing safe physical training, or that I have obtained physician clearance. Automated biological safety caps (such as Da Sam Sing 48-hour recovery spacing and tendon isometric limits) are educational training guardrails and do not constitute medical diagnosis or treatment. If I experience sharp joint pain, dizziness, or acute injury, I will stop immediately and consult a licensed physician.',
  },
  {
    bit: 3,
    id: 'privacy_notice',
    title: 'QMMA Personal Privacy & 90-Day Video Purge Notice',
    summary:
      'Understand 100% personal QMMA hosting, minor Private 1:1 defaults, and automatic 90-day raw video deletion.',
    fullText:
      'QMMA operates strictly as an independent personal school platform on hunggarscience.com with zero corporate affiliation. Date of birth is used solely for deterministic under-18 minor safety enforcement. All raw Gate demonstration videos are automatically purged 90 days after upload (following a 7-day download notice), while Gate pass/retry records and Shifu coaching notes are retained.',
  },
  {
    bit: 4,
    id: 'wu_de_pledge',
    title: 'Secular Wu De (Martial Virtue) Etiquette Pledge',
    summary:
      'Commit to non-sectarian martial discipline, humility, safe training habits, and respectful cohort conduct.',
    fullText:
      'I pledge to uphold Wu De (Martial Virtue) in a strictly secular, respectful spirit: training with patience and consistency, never misusing Hung Gar techniques for aggression, respecting fellow students privacy, and honoring Shifu safety boundaries.',
  },
  {
    bit: 8, // Wait: let's keep bit values sequential powers of 2: 1, 2, 4, 8, 16 -> sum = 31!
    id: 'no_asarum_aconite',
    title: '0% Asarum / 0% Raw Aconite Safety Acknowledgment',
    summary:
      'Acknowledge strict QMMA prohibition against toxic traditional liniment herbs (Asarum / Xi Xin and Raw Aconite / Cao Wu).',
    fullText:
      'I acknowledge QMMA zero-tolerance botanical safety policy: traditional Dit Da Jow or external/internal martial preparations containing Asarum (Xi Xin / aristolochic acid) or Raw Aconite (Chuan Wu / Cao Wu) are strictly prohibited. I will never prepare, apply, or recommend Asarum or Raw Aconite products in connection with QMMA training.',
  },
].map((item, idx) => ({
  ...item,
  bit: 1 << idx, // Guarantees 1, 2, 4, 8, 16 (sum = 31)
}));
