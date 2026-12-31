import audioOverviewsSeed from '../../seed/vol-1-no-sash/audio_overviews.json' with { type: 'json' };

export const AUDIO_OVERVIEW_COUNT = audioOverviewsSeed.overviews.length;

export interface WelcomeBullet {
  title: string;
  body: string;
}

export const WELCOME_COPY = {
  eyebrow: 'Private 1:1 Student Orientation',
  getHeading: (displayName: string): string => `Welcome to Scientific Hung Gar, ${displayName}`,
  subhead:
    'Your training portal adapts every session to your space, recovery, and current sash—so you build lasting skill without guesswork.',
  bullets: [
    {
      title: 'Train in 3 Taps on Today',
      body: 'Pick 30, 60, or 90 minutes, check your space, sleep, and soreness, then launch Mode A (Guided Timer) or Mode B (Scrollable Card).',
    },
    {
      title: 'Progress Through Gates & Spiral Review',
      body: `Study lessons, interactive biomechanics diagrams, and ${AUDIO_OVERVIEW_COUNT} chapter audio guides in Curriculum, then submit a private Gate video for Shifu feedback.`,
    },
    {
      title: 'Built-In Safety & Direct Coaching',
      body: 'Short sleep or sore joints trigger automatic drill swaps, and Ask Shifu gives you a private 1:1 line to Shifu anytime.',
    },
  ] as readonly WelcomeBullet[],
  primaryCta: "Enter Today's Workout",
  secondaryCta: 'Take a Quick Guided Tour',
  navLabel: 'Welcome & Tour',
  audioStatusPendingNote:
    "Shifu's welcome recording is being finalized—use the quick guide below or open the Walkthrough Drawer anytime.",
} as const;

export type TutorialTrackId = 'quick-start' | 'multi-track-spiral' | 'safety-privacy-ask';

export interface TutorialStep {
  title: string;
  body: string;
}

export interface TutorialTrack {
  id: TutorialTrackId;
  title: string;
  durationLabel: string;
  steps: readonly TutorialStep[];
}

export const TUTORIAL_TRACKS: readonly TutorialTrack[] = [
  {
    id: 'quick-start',
    title: 'Quick Start: Train Today',
    durationLabel: '~90s',
    steps: [
      {
        title: 'Pick Your Session Length',
        body: 'Choose 30, 60, or 90 minutes on Today. Every session automatically balances warm-up, stances, strikes, conditioning, and recovery to fit your clock.',
      },
      {
        title: 'Run Your Space, Sleep & Soreness Check',
        body: "Select Tight (2x2m), Standard (3x3m), or Open space, enter last night's sleep, and tap any sore joints. Under 6 hours of sleep automatically swaps heavy loads for safe recovery.",
      },
      {
        title: 'Choose Mode A or Mode B',
        body: 'Mode A runs a dark-screen guided timer with a 1:2 breathing pacer; Mode B gives you a clean checklist card you can tap through at your own pace.',
      },
      {
        title: 'Swap Drills Mid-Session Anytime',
        body: 'If a drill feels wrong in the moment, tap Swap Drill (Mode A) or Swap (Mode B) to trade it for a safe biomechanically equivalent option without losing session credit.',
      },
      {
        title: 'Hit 75% to Earn Weekly Streak Credit',
        body: 'Complete at least 75% of your scheduled phases before Sunday 11:59 PM (your local timezone) to count toward your Weekly Commitment Streak.',
      },
    ],
  },
  {
    id: 'multi-track-spiral',
    title: 'New vs. Ranked Student: Multi-Track Spiral',
    durationLabel: '~2m',
    steps: [
      {
        title: 'Starting Out: Vol 1 (No Sash)',
        body: `New students start in Vol 1 (No Sash): 5 Gates, 30 structured lessons, interactive biomechanics diagrams, and ${AUDIO_OVERVIEW_COUNT} chapter audio guides you can play on your lock screen.`,
      },
      {
        title: 'Ranked Students: Multi-Track Mixing',
        body: 'Once you earn White Sash, Active Track Focus lets you blend 30% No Sash / 70% White Sash, 50% / 50%, or isolate a single track.',
      },
      {
        title: 'Why Old Drills Come Back (Spiral Review)',
        body: 'Your workout builder uses a 21-day Merzenich neuroplastic spiral—bringing back earlier drills before retention fades so fundamentals stay sharp alongside new material.',
      },
      {
        title: 'Pass Gates to Unlock Next Chapters',
        body: "When you reach the end of a Gate's lessons, submit a short (<3 min) practice video in Gate Upload. Shifu reviews your mechanics and unlocks the next Gate (PASS) or sends targeted cues (RETRY).",
      },
      {
        title: 'Weekly Goal Boundaries & Locked Sashes',
        body: 'Your weekly session target locks during an active Gate and can be adjusted between Gates. Higher sashes stay locked until cleared by Shifu (Blue Sash requires age 18+).',
      },
    ],
  },
  {
    id: 'safety-privacy-ask',
    title: 'Safety, Privacy & Ask Shifu',
    durationLabel: '~90s',
    steps: [
      {
        title: 'Built-In Joint, Spine & Conditioning Caps',
        body: 'Workouts enforce a 10-minute isometric tendon cap, cap Da Sam Sing forearm conditioning at 48 cycles with a 48-hour cooldown, and exclude spinal-crunch sit-ups.',
      },
      {
        title: 'Readiness First: Sleep & Soreness Protection',
        body: 'Logging under 6 hours of sleep or tapping a sore joint removes high-impact power and heavy-bag phases while keeping joint mobility and 1:2 vagal recovery intact.',
      },
      {
        title: 'Private 1:1 Video Storage & 90-Day Purge',
        body: 'Gate videos upload straight to private encrypted storage for Shifu review and are automatically purged after 90 days while keeping your pass record and feedback notes.',
      },
      {
        title: 'Under-18 Youth & Guardian Protections',
        body: 'Under-18 accounts require verified parent/guardian consent, default strictly to Private 1:1 uploads, and lock adult-only Blue Sash progression until age 18.',
      },
      {
        title: 'Ask Shifu 1:1 Anytime',
        body: 'Have a form, soreness, or Gate question? Use Ask Shifu for a private 1:1 thread directly with Shifu (guardian-visible for under-18 students).',
      },
    ],
  },
];

export const HELP_BUBBLES = {
  navShell: {
    welcomeTourButton:
      "Open the 3-track walkthrough drawer anytime or jump back to Shifu's welcome page.",
    audioMiniPlayer: `Listen to all ${AUDIO_OVERVIEW_COUNT} Vol 1 chapter audio guides with lock-screen playback, 15s skip, and speed controls—your spot saves automatically.`,
  },
  today: {
    weeklyStreak:
      'Tracks your active weekly streak and completed sessions toward your weekly goal. Weeks roll over Sunday at 11:59 PM in your local timezone.',
    todaysDynamicWorkout:
      'Start your next guided Lesson Workout (with Warm-Up, new knowledge, sets/reps, watch-out-for fixes, and Closing Ritual) or switch to a 21-day Spiral Mix.',
    sessionDuration:
      'Pick 30, 60, or 90 minutes. Every duration scales warm-up, stances, strikes, conditioning, and recovery cleanly to your clock.',
    activeTrackFocus: (hasWhiteSash: boolean): string =>
      hasWhiteSash
        ? 'Choose how your session blends tracks: 30% No Sash / 70% White Sash, 50/50 balanced, or a single track.'
        : 'New students focus on Vol 1: No Sash while higher sashes stay locked until you pass your Gate checkpoints.',
    spaceSleepInjuryCheck:
      "Set your room size, training gear, last night's sleep, and sore joints. Under 6 hours of sleep or flagged joints automatically swap heavy drills for safe recovery.",
    modeLaunchButtons:
      'Mode A runs a dark-screen guided timer with a 1:2 breathing pacer; Mode B opens a scrollable checklist card you can tap at your own pace.',
    activeGateCheckpoint:
      "Shows your current Gate progress and latest Shifu review status. Finish the Gate's lessons to unlock your practice video upload.",
    weeklyCommitmentTarget:
      'Your weekly session goal stays locked during an active Gate and can only be changed after passing a Gate before starting the next one.',
    askShifuCard:
      'Opens a private 1:1 thread with Shifu for questions on stance mechanics, soreness swaps, or Gate readiness.',
  },
  workoutSession: {
    sessionHeaderProgress:
      'Shows your session length and how many scheduled phases you have checked off—hit 75% or more to earn weekly streak credit.',
    modeToggle:
      'Switch anytime between Mode A (Guided Timer) and Mode B (Scrollable Card) without losing your completed phases.',
    safetyBanners:
      'Explains automatic safety adjustments applied to this workout based on your sleep, sore joints, or 48-hour conditioning cooldown.',
    formExecutionCues:
      'Step-by-step execution instructions paired with sets/reps, your one-line external Focus Cue, and Watch-Out-For fixes (hidden during active Flow rounds).',
    breathingPacer:
      'Guides a 1:2 parasympathetic rhythm (4-second inhale, 8-second exhale) to steady heart rate and reinforce relaxed power.',
    swapDrill:
      'Replaces the current drill with a safe biomechanically equivalent alternative—useful if your space or joints change mid-session.',
    sessionCompletionFooter:
      'Save your checked phases now or mark all phases complete. Finishing at least 75% of scheduled phases counts toward your weekly streak.',
  },
  curriculum: {
    pageHeaderAtlases: `Browse your active lessons, ${AUDIO_OVERVIEW_COUNT} NotebookLM chapter audio guides, and full-sheet biomechanics atlases grouped by technique range.`,
    activeTrackCard:
      'Tracks your active sash progression, current Gate, and lesson checkpoint across your enrolled curriculum.',
    gateCardBiomechanics:
      'Each Gate bundles lessons and drills you must demonstrate in a short clip to advance. Tap Biomechanics on any technique for its interactive force and angle card.',
    higherSashRoadmap: (isMinor: boolean): string =>
      isMinor
        ? 'Preview future sash tracks ahead. Higher sashes unlock only after Shifu clearance, and Blue Sash stays locked until age 18.'
        : 'Preview future sash tracks ahead. Higher sashes stay locked until you clear each Gate and receive Shifu clearance.',
  },
  gateUpload: {
    requiredTechniques:
      'Review every technique required in your Gate clip so Shifu can verify your stance alignment, guard geometry, and mechanics.',
    uploadGateVideo:
      'Upload one MP4, MOV, or WebM clip up to 3 minutes (250 MB max). Videos go directly to private encrypted storage and auto-purge after 90 days.',
    uploadPrivacy: (isMinor: boolean, cohortFeedAllowed: boolean): string => {
      if (isMinor && !cohortFeedAllowed) {
        return 'Under-18 accounts default strictly to Private 1:1 (Student + Shifu only) unless a parent or guardian opts into cohort sharing.';
      }
      if (isMinor && cohortFeedAllowed) {
        return 'Guardian consent allows Shared Cohort Feed, or you can keep any upload Private 1:1 (Student + Shifu only).';
      }
      return 'Choose Private 1:1 (Student + Shifu only) or share with your invite-only cohort feed.';
    },
    optionalNoteToShifu:
      'Point Shifu to specific reps, breathing cues, or joint questions you want checked during review.',
    submissionHistory:
      "Lists every upload attempt, PASS/RETRY status, and Shifu's written coaching feedback—preserved even after raw clips purge at 90 days.",
  },
  askShifu: {
    pageHeader: (opts: { isMinor: boolean; role: 'ADMIN_SHIFU' | 'STUDENT' }): string => {
      if (opts.role === 'ADMIN_SHIFU') {
        return "Review incoming student questions, inspect minor/sash context, and save coaching replies directly to each student's log.";
      }
      if (opts.isMinor) {
        return 'Send a private 1:1 question to Shifu anytime. For under-18 students, questions and replies stay guardian-visible.';
      }
      return 'Send a private 1:1 question directly to Shifu on form, soreness swaps, exercise science, or Gate readiness.';
    },
    questionTopic:
      'Pick the topic that best matches your question so Shifu sees the right training context immediately.',
    yourQuestion:
      'Write 10 to 1,000 characters describing what you feel, which lesson or drill you are on, and what you want checked.',
    questionHistory: (role: 'ADMIN_SHIFU' | 'STUDENT'): string =>
      role === 'ADMIN_SHIFU'
        ? 'Shows all student questions with topic tags, open/answered badges, and inline reply boxes.'
        : "Tracks your submitted questions, open/answered status, and Shifu's written responses in one private log.",
  },
} as const;
