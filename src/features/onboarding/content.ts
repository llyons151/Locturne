/**
 * Onboarding copy and choices. Voice rules: docs/VOICE.md (brief, deadpan, no
 * exclamation points, no guilt, no statistics in Loc's mouth).
 * Flow and evidence: docs/ONBOARDING_CONVERSION.md.
 */

import {
  DEFAULT_DOWNTIME_MINUTES,
  DEFAULT_DOWNTIME_STEPS,
  DEFAULT_PUSHUP_GOAL,
  downtimeMinutesOf,
  downtimeStepsOf,
  getPendingRoutine,
  getRoutine,
  hasRoutine,
  pushupGoalOf,
  pullupGoalOf,
  benchGoalOf,
  DEFAULT_PULLUP_GOAL,
  DEFAULT_BENCH_GOAL,
  type WakeMethod,
} from '@/lib/routine';
import { minutesLabel } from '@/lib/wake/downtime';
import { getMorningPlace } from '@/lib/place-spot';
import { getScanCode } from '@/lib/scan-code';

import { formatWhen } from './estimate';

import { stepsFor, type Pain, type StepId } from './navigation';

export type Choice<T> = { label: string; value: T };

/** "1 AM", "12:30 AM", "midnight": answers read like speech, so no ":00". */
const spoken = (minutes: number) => formatWhen(minutes).replace(':00', '');

export type Answers = {
  /**
   * The pain they picked first (`pain`): which end of the night the flow leads with
   * (docs/ONBOARDING_BRANCHES.md). Missing reads as `all`, today's flow.
   */
  pain?: Pain;
  /** `night-feel` (night branch): what the late scrolling is, mostly. Picks the offer's headline. */
  nightFeel?: string;
  /**
   * `worst-time` (overall branch): when the phone gets them worst. `night` or `morning` picks the end
   * of the night the numbers lead with (`leadFor`); every answer picks the offer's headline.
   */
  worstTime?: string;
  nightMinutes?: number;
  nightsPerWeek?: number;
  /** The nights picked on the day circles, Monday = 0. Their count is `nightsPerWeek`. */
  scrollDays?: number[];
  bedtime: number;
  wake: number;
  morningMinutes?: number;
  timeBack?: string;
  /** `age`, as the middle of the band they picked: only for the reveal's lifetime number. */
  age?: number;
  /**
   * "How'd you find me?" Attribution only: never used in the number. The one exception to
   * "every answer feeds the number or a setting" (docs/sub-club/APPLIED_TO_LOCTURNE.md, O1).
   */
  found?: string;
  /**
   * Stand-in app names for the web preview. On iOS the picks never reach JS: Apple's picker
   * saves opaque tokens in the App Group, so no copy may name an app.
   */
  apps: string[];
  /** How they prove they're up (`method`). A skip leaves 200 steps. */
  method?: WakeMethod;
  plan: 'annual' | 'monthly';
  /** Works nights: the schedule is a block window, not a sleep window. */
  shift?: boolean;
  /** "Remind me before the trial ends" on the paywall. On by default: the reminder is a promise. */
  remindTrial: boolean;
};

export const initialAnswers: Answers = {
  bedtime: 23 * 60 + 30,
  wake: 7 * 60,
  apps: [],
  plan: 'annual',
  remindTrial: true,
};

/** The step order lives with the rules for moving through it. */
export { PAINS, STEPS, stepsFor, type Pain, type StepId } from './navigation';

/**
 * The progress bar's three chapters (Headway's split bar, docs/ONBOARDING_10.md): your
 * mornings, your nights, your setup. Welcome, offer and post-purchase screens hide the bar, so
 * the paywall never reads as one more step.
 */
export function chaptersFor(pain: Pain | undefined): StepId[][] {
  const steps = stepsFor(pain);
  const at = (step: StepId) => steps.indexOf(step);
  // `age`, `pain` and the four after it are the first chapter: the times and the branch's own end of
  // the night. `age` and `pain` are the same pages on every branch, so they open the bar before one is picked.
  const first = at('age');
  return [
    steps.slice(first, first + 6),
    steps.slice(first + 6, at('reveal') + 1),
    steps.slice(at('method'), at('commit') + 1),
  ];
}

/** `all`'s chapters: your mornings, your nights, your setup. */
export const CHAPTERS: StepId[][] = chaptersFor('all');

/*
 * The branches (docs/ONBOARDING_BRANCHES.md). One question near the start picks which end of
 * the night the flow leads with. The mechanism is the same for everyone (apps sleep at bedtime,
 * wake when you're up), so each branch tells it from the end that hurts. Copy is DRAFT for the
 * founder's voice pass, like every Loc line.
 */

/**
 * "Which one sounds like you?" Options are things that happen to them, not confessions.
 * `night` first: it's the most common in-bed pain and the largest minutes. "All of it" last,
 * as the catch-all, and it gets today's flow.
 */
export const PAIN: Choice<Pain>[] = [
  { label: 'Bedtime turns into 1 AM.', value: 'night' },
  { label: 'I wake up and scroll in bed.', value: 'morning' },
  { label: 'Too much phone. All day.', value: 'overall' },
  { label: 'Honestly? All of it.', value: 'all' },
];

/** `night-feel`: "What's the late scrolling, mostly?" `mine` is revenge bedtime procrastination. */
export const NIGHT_FEEL: Choice<string>[] = [
  { label: 'The only time that’s mine.', value: 'mine' },
  { label: 'One more video. Then it’s 1 AM.', value: 'one-more' },
  { label: 'My hand just does it.', value: 'reflex' },
  { label: 'I can’t sleep, so I scroll.', value: 'cant-sleep' },
];

/**
 * `worst-time`: "When does it get you worst?" The overall branch never said which end of the
 * night hurts, so this asks. The daytime answers are honest too: the app starts in bed anyway.
 */
export const WORST_TIME: Choice<string>[] = [
  { label: 'Right before I sleep.', value: 'night' },
  { label: 'The second I wake up.', value: 'morning' },
  { label: 'When I should be working.', value: 'work' },
  { label: 'Any time I’m bored.', value: 'bored' },
];

/**
 * `age`: "How old are you?" Bands, not a number, so it's one tap. Each value is a rough middle
 * of its band, and the open-ended last one leans old so the lifetime number never overstates.
 */
export const AGE: Choice<number>[] = [
  { label: 'Under 18', value: 16 },
  { label: '18 to 24', value: 21 },
  { label: '25 to 34', value: 30 },
  { label: '35 or older', value: 45 },
];

/**
 * "In bed at 11:30 PM. When does the phone actually go down?" Answered in their own clock
 * (group E in docs/design-references/onboarding-library/_analysis): each choice is bedtime
 * plus the minutes in `value`, so the number is a subtraction they can see.
 */
const NIGHT_OFFSETS = [5, 30, 60, 150];

export function nightMinuteChoices(bedtime: number): Choice<number>[] {
  return NIGHT_OFFSETS.map((value, i) => ({
    value,
    label: i === 0 ? 'Pretty much straight away' : i === NIGHT_OFFSETS.length - 1 ? 'Later. Don’t ask.' : `Around ${spoken(bedtime + value)}`,
  }));
}

/** "Alarm at 7:00 AM. When do your feet hit the floor?" The alarm plus `value` minutes. */
const MORNING_OFFSETS = [3, 15, 45, 75];

export function morningMinuteChoices(wake: number): Choice<number>[] {
  return MORNING_OFFSETS.map((value, i) => ({
    value,
    label: i === 0 ? 'Straight up' : i === MORNING_OFFSETS.length - 1 ? 'Later than that' : `Around ${spoken(wake + value)}`,
  }));
}

/**
 * The offer's headline from the branch's feeling answer, before the `time-back` fallbacks.
 * `{phoneDown}` is when the phone usually goes down. `all` and `morning` have no feeling
 * question, so they always get the fallback.
 */
export function feelingOffer(answers: Pick<Answers, 'pain' | 'nightFeel' | 'worstTime'>, phoneDown: string): string | undefined {
  if (answers.pain === 'night') return NIGHT_FEEL_OFFER[answers.nightFeel ?? '']?.replace('{phoneDown}', phoneDown);
  if (answers.pain === 'overall') return WORST_TIME_OFFER[answers.worstTime ?? ''];
  return undefined;
}

const NIGHT_FEEL_OFFER: Record<string, string> = {
  mine: 'Your evening. Then actual sleep.',
  'one-more': 'Nights that end when you said.',
  reflex: 'Nothing to reach for at {phoneDown}.',
  'cant-sleep': 'Dark, quiet, nothing to open.',
};

// The daytime answers get the reason it starts in bed: win the ends, the middle follows.
const WORST_TIME_OFFER: Record<string, string> = {
  night: 'Nights that end at bedtime.',
  morning: 'Mornings that start with you.',
  work: 'Start the day before your apps do.',
  bored: 'Bed first. The rest of the day follows.',
};

export const TIME_BACK: Choice<string>[] = [
  { label: 'Sleep more', value: 'sleep' },
  { label: 'Read', value: 'read' },
  { label: 'Work out', value: 'workout' },
  { label: 'Study', value: 'study' },
];

/** `time-back`'s choices with the branch's likeliest answer first. */
export function timeBackChoices(pain: Pain | undefined): Choice<string>[] {
  const order = TIME_BACK_ORDER[pain ?? 'all'];
  return order ? order.map((value) => TIME_BACK.find((c) => c.value === value)!) : TIME_BACK;
}

const TIME_BACK_ORDER: Partial<Record<Pain, string[]>> = {
  night: ['sleep', 'read', 'study', 'workout'],
  morning: ['workout', 'study', 'sleep', 'read'],
};

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** `time-back`, asked after the running total: "9 hours a week back. What would you do with them?" */
export function timeBackQuestion(amount: string): string {
  return `${upperFirst(amount)} a week back. What would you do with ${amount.endsWith('s') ? 'them' : 'it'}?`;
}

/**
 * The paywall's headline: their weekly hours, as their own time back. Not "for workouts" or "for
 * reading" from `time-back`: that read like a workout app (user 2026-10-28).
 */
/**
 * The paywall's headline with no hours of their own to lead with (a light user): what they said hurts, back
 * (user 2026-11-08: "take back your mornings or take back your nights based on what they said their pain was").
 */
export function painHeadline(pain: Pain | undefined): string {
  if (pain === 'night') return 'Take back your nights.';
  if (pain === 'morning') return 'Take back your mornings.';
  if (pain === 'overall') return 'Take back your days.';
  return 'Take back your nights and mornings.';
}

export function plansHeadline(amount: string): string {
  return `${upperFirst(amount)} a week of your time back.`;
}

/**
 * Where they heard about Locturne. Payers per 1K views needs to know which channel an
 * install came from, and Opal calls this question its most reliable attribution.
 */
export const FOUND: Choice<string>[] = [
  { label: 'TikTok', value: 'tiktok' },
  { label: 'Instagram', value: 'instagram' },
  { label: 'YouTube', value: 'youtube' },
  { label: 'Somewhere else', value: 'else' },
];

/**
 * The quiz's buttons are the person's reply to him, not "Continue" (Gentler Streak, Focus
 * Friend, Duolingo's "I'm committed"). Shown once an answer is picked.
 */
export const REPLY_BUTTON: Partial<Record<StepId, string>> = {
  age: 'That’s right.',
  pain: 'That’s the one.',
  'night-feel': 'That’s me.',
  'worst-time': 'That’s when.',
  found: 'That’s how.',
  bedtime: 'That’s bedtime.',
  wake: 'That’s the alarm.',
  'night-minutes': 'Roughly.',
  'nights-per-week': 'That’s the lot.',
  'morning-minutes': 'Sounds right.',
  method: 'That’s my morning.',
};

/** Paywall headline, echoing the answer to "what would you do with them?" */
export const OFFER_HEADLINES: Record<string, string> = {
  sleep: 'Earlier nights. For both of us.',
  read: 'Reading, then. Books don’t autoplay.',
  workout: 'Workouts, then. I’ll supervise from the couch.',
  study: 'Studying, then. I’ll guard the snacks.',
  else: 'Your nights back. Mine too.',
};

/** For people who barely use their phone in bed: the pitch is mornings, not a cost. */
/** Under 18 (`AGE`'s "Under 18"): the plans page gets the Ask a parent path. Unknown age is treated as an adult. */
export function isMinor(age: number | undefined): boolean {
  return age !== undefined && age < 18;
}

/**
 * What "Ask a parent" sends (DRAFT, for the founder's voice pass). Written for the parent, not in Loc's voice:
 * what it is, what it costs, and the two ways it gets paid for a teen's Apple Account. Ask to Buy is the real
 * request (the plans button sends it, docs/reports/Why installs dont convert.md); this is for teens who aren't
 * on a family plan, or whose parent needs to know what they're approving.
 */
export function parentMessage({ trialDays, price, per, url }: { trialDays: number | null; price: string; per: 'year' | 'month'; url: string | null }): string {
  const cost = trialDays ? `${trialDays} days free, then ${price}/${per}` : `${price}/${per}`;
  return [
    'Can you help me get Locturne? It puts my apps to sleep at bedtime and won’t wake them until I’m out of bed in the morning.',
    `${cost}, cancel anytime.`,
    'If we’re on Family Sharing, I tap Ask on my phone and you approve it on yours. If not, you can add me to Family Sharing, or put an Apple Gift Card on my Apple Account.',
    url,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const LIGHT_OFFER_HEADLINE = 'Mornings, then. Mine too.';

/**
 * Both scroll questions skipped (`Estimate.skipped`): no number of theirs exists, so the reveal
 * never makes one up or calls them light. It plays the same count for the average instead, about
 * 4 hours a week, said as the average (user, 2026-10-27). `SKIPPED_WEEKLY_MINUTES` is the sum.
 */
export const SKIPPED_REVEAL = {
  headline: 'Fine. Keep your secrets.',
  average: ['The average is ', 'about 4 hours', ' a week on the phone in bed.'] as [string, string, string],
};
/** `time-back` after skipping both: no amount of theirs to name. */
export const SKIPPED_TIME_BACK = 'Say you got that time back. What would you do with it?';

/*
 * Prices, trials and the exit-offer arm all come from the store (`getOffers` in
 * src/lib/purchases.ts), never from here: StoreKit localizes each price, and a trial only
 * exists when this Apple ID is eligible for the intro offer.
 *
 * The exit offer is an A/B test, not a decision: discounts have lost at other apps once
 * refunds were counted, and an extension beat a discount at Coconote
 * (docs/sub-club/APPLIED_TO_LOCTURNE.md, test 3). Judge the arms on net revenue after
 * refunds per install at day 35. `half-price` also shows up as a downgrade in iOS Settings.
 * Each install gets an arm at random, kept and sent to RevenueCat as the `exit_arm`
 * attribute; `exit_arm` in the current offering's metadata overrides it for everyone
 * (src/lib/revenuecat.ts). Preview one with `?exit=<arm>`.
 */
export {
  DEFAULT_EXIT_ARM as DEFAULT_EXIT_OFFER,
  EXIT_ARMS as EXIT_OFFERS,
  type ExitArm as ExitOffer,
} from '@/lib/purchases';

/**
 * His line under the paywall title, from the trial length the store reports. It says "try",
 * never "free": Apple 3.1.2 rejects trial wording bigger than the billed price, and this line
 * is set larger than the plan prices.
 */
export function trialVoice(days: number): string {
  return `Try me for ${days === 7 ? 'a week' : `${days} nights`}. I’ll sleep through most of it.`;
}

/**
 * "How will you show me you're up?": every way, 200 steps first (the default since
 * 2026-10-10). Skippable: a skip keeps 200 steps, and Routine changes it later.
 * `steps` and `reps`: the goals in use (`morningGoals`), so a rerun names Routine's.
 */
export function methodChoices(steps = 200, reps: number = DEFAULT_PUSHUP_GOAL): Choice<WakeMethod>[] {
  return [
    { label: `Walk ${steps} steps`, value: 'steps' },
    { label: 'Dance for 10 seconds straight', value: 'dance' },
    { label: 'Scan a code in another room', value: 'scan' },
    { label: 'Get to a place, like the gym', value: 'place' },
    { label: `${reps} push-ups on the floor`, value: 'pushups' },
    { label: 'Step away for an hour', value: 'downtime' },
  ];
}

/** Every line after the method question that says how they prove they're up. */
export const METHOD_COPY: Record<
  WakeMethod,
  {
    /** His reaction on the method screen once one is picked. */
    echo: string;
    /** On the schedule card, between bedtime and the alarm. */
    short: string;
    /** The paywall checklist. */
    check: string;
    /** "Your apps can't open from {bed} until …" */
    until: string;
    /** The `commit` title, after "Phone down at {bed}." */
    commit: string;
    /** His line on `offer`, under the headline. */
    offer: string;
    /** `armed`: what wakes them, under "Tomorrow 7:00 AM", and a quieter note when there's setup first. */
    morning: MorningLine;
  }
> = {
  // Dance (wake/dance.ts): written for the default, 10 seconds straight.
  dance: {
    echo: 'Bears don’t dance. I’ll make an exception.',
    short: 'Dance',
    check: 'Awake again after 10 seconds of dancing',
    until: 'you’ve danced 10 seconds straight',
    commit: '10 seconds of dancing to wake them.',
    offer: '10 seconds of dancing. I’ll be watching. Unfortunately.',
    morning: { line: 'Open me, stand back and dance for 10 seconds.' },
  },
  steps: {
    echo: 'About two minutes of walking. I timed it.',
    short: '200 steps',
    check: 'Awake again after 200 morning steps',
    until: 'you’ve walked 200 steps',
    commit: 'Up for 200 steps.',
    offer: '200 steps. I’ll complain about every one.',
    morning: { line: 'Walk 200 steps from your alarm, then open me.' },
  },
  scan: {
    echo: 'Another room. Choose it wisely.',
    short: 'Scan',
    check: 'Awake again once you scan your code',
    until: 'you’ve scanned your code',
    commit: 'Up to scan your code.',
    offer: 'One walk to your code. I’ll complain the whole way.',
    morning: { line: 'Scan your code to wake your apps.', note: 'Set it up from Home once you’re in, in another room. Until then, 200 steps works.' },
  },
  place: {
    echo: 'Outside. In the morning. Bold.',
    short: 'Your place',
    check: 'Awake again once you reach your place',
    until: 'you’ve reached your place',
    commit: 'Out the door to wake them.',
    offer: 'One trip to your place. I’ll complain the whole way.',
    morning: { line: 'Check in at your place to wake your apps.', note: 'Pick it in Routine today. Until then, 200 steps works.' },
  },
  pushups: {
    echo: '10 push-ups. I’ll count. Out loud. Slowly.',
    short: 'Push-ups',
    check: 'Awake again after 10 push-ups',
    until: 'you’ve done 10 push-ups',
    commit: '10 push-ups to wake them.',
    offer: '10 push-ups. I’ll count every one, disappointed.',
    morning: { line: 'Open me and do 10 push-ups where I can see you.' },
  },
  // Pull-ups and the bench press (2026-11-21) aren't offered in onboarding's method question, only in Routine;
  // these read if one is picked there and the plans are opened again. Written for the defaults.
  pullups: {
    echo: '5 pull-ups. I’ll count. I can’t do one.',
    short: 'Pull-ups',
    check: 'Awake again after 5 pull-ups',
    until: 'you’ve done 5 pull-ups',
    commit: '5 pull-ups to wake them.',
    offer: '5 pull-ups. I’ll count every one, jealous.',
    morning: { line: 'Open me and do 5 pull-ups where I can see you.' },
  },
  bench: {
    echo: '10 bench reps. I’ll count. I can’t lift the bar.',
    short: 'Bench press',
    check: 'Awake again after 10 bench reps',
    until: 'you’ve benched 10 reps',
    commit: '10 bench reps to wake them.',
    offer: '10 bench reps. I’ll count every one, from the floor.',
    morning: { line: 'Open me and bench 10 reps where I can see you.' },
  },
  // Touch grass and Sunlight (wake/photo.ts, 2026-11-21): Routine only, like pull-ups and the bench press.
  grass: {
    echo: 'Touch grass. The internet finally said something useful.',
    short: 'Touch grass',
    check: 'Awake again once you photo real grass',
    until: 'you’ve touched grass',
    commit: 'Outside to touch grass.',
    offer: 'One photo of real grass. Fake plants get reported.',
    morning: { line: 'Go outside and take a photo of grass to wake your apps.' },
  },
  sun: {
    echo: 'The sun. Big, bright, ignored by you since 2019.',
    short: 'Sunlight',
    check: 'Awake again once you photo the sun',
    until: 'you’ve found the sun',
    commit: 'Outside to find the sun.',
    offer: 'One photo of the sun. Lamps don’t count. I checked.',
    morning: { line: 'Go outside and take a photo of the sun to wake your apps.' },
  },
  // Pet your pet (wake/pet.ts, 2026-11-23): a photo of your hand on your cat or dog. Routine only.
  pet: {
    echo: 'Your pet gets a morning pat. Finally, someone in this house gets affection.',
    short: 'Pet your pet',
    check: 'Awake again once you photo your hand on your pet',
    until: 'you’ve petted your pet',
    commit: 'Up to pet your pet.',
    offer: 'One photo of you petting them. Out of bed. Stuffed ones get reported.',
    morning: { line: 'Get up and take a photo of your hand on your cat or dog to wake your apps.' },
  },
  // Make your bed (wake/bed.ts, 2026-11-23): a photo of it made, against the one from setup. Routine only.
  bed: {
    echo: 'Make your bed. Your mother has been saying it for years. Now I am.',
    short: 'Make your bed',
    check: 'Awake again once you photo your bed, made',
    until: 'you’ve made your bed',
    commit: 'Up to make your bed.',
    offer: 'One photo of your bed, made. Lumps get reported.',
    morning: { line: 'Make your bed, then take a photo of it to wake your apps.', note: 'Set it up in Routine today. Until then, 200 steps works.' },
  },
  // Step away (wake/downtime.ts): written for the defaults, 30 steps and 1 h (`methodCopyFor` swaps in others).
  downtime: {
    echo: 'An hour of nothing. I was born for this.',
    short: 'Step away',
    check: 'Awake again 1 h after your first 30 steps',
    until: 'you’re up and 1 h has passed',
    commit: '30 steps, then 1 h phone-free.',
    offer: '30 steps, then an hour of quiet. I’ll nap through it.',
    morning: { line: 'Walk 30 steps. Your apps wake 1 h after.' },
  },
};

type MethodCopy = (typeof METHOD_COPY)[WakeMethod];

/** The first wake-up on `armed`: the one thing to do, a quieter setup note, and its label if not "Morning". */
export type MorningLine = { line: string; note?: string; when?: 'Morning' | 'Afternoon' };

/**
 * `METHOD_COPY` for the step goal in use. The copy is written for onboarding's 200; a rerun
 * (See plans) keeps the goal saved in Routine, which can be 100, 300 or 500.
 */
export function methodCopy(
  method: WakeMethod,
  { codeWaits = false, wake }: { codeWaits?: boolean; wake?: number } = {},
): MethodCopy {
  const copy = methodCopyFor(method, codeWaits);
  // A night shift's wake-up is in the afternoon: its label isn't "Morning" (`wakePart`).
  const part = wake === undefined ? 'Morning' : wakePart(wake);
  if (part === 'Morning') return copy;
  return { ...copy, morning: { ...copy.morning, when: part } };
}

/**
 * The first wake-up's part of the day, from its time (minutes since midnight): "Afternoon" from
 * noon on, as `wakeDayFor` ("Later today") and the scan screen's `morningName` say it.
 */
export function wakePart(wake: number): 'Morning' | 'Afternoon' {
  return wake >= 12 * 60 ? 'Afternoon' : 'Morning';
}

/** The first morning of a returning scan or place user, whose code or place is already set. */
const SET_UP_MORNING = {
  scan: { line: 'Walk to your code and scan it.' },
  place: { line: 'Get to your place and check in.' },
};

/** Setup finished at night, with no code or place yet: it waits for the day after. */
const WAITING_MORNING = {
  scan: { line: 'No code yet, so 200 steps wakes them.', note: 'Set up your code from Home during the day.' },
  place: { line: 'No place yet, so 200 steps wakes them.', note: 'Pick your place in Routine during the day.' },
};

/**
 * The step target, push-up count and Step away's steps and timer the first morning runs on: the
 * routine tomorrow runs on, a Routine edit waiting for bedtime included (`saveSetup`), or the
 * defaults on a first run.
 */
export function morningGoals(): { steps: number; reps: number; pullups: number; bench: number; downtimeSteps: number; downtimeMinutes: number } {
  const next = hasRoutine() ? (getPendingRoutine()?.routine ?? getRoutine()) : null;
  return {
    steps: next?.stepGoal ?? 200,
    reps: next ? pushupGoalOf(next) : DEFAULT_PUSHUP_GOAL,
    pullups: next ? pullupGoalOf(next) : DEFAULT_PULLUP_GOAL,
    bench: next ? benchGoalOf(next) : DEFAULT_BENCH_GOAL,
    downtimeSteps: next ? downtimeStepsOf(next) : DEFAULT_DOWNTIME_STEPS,
    downtimeMinutes: next ? downtimeMinutesOf(next) : DEFAULT_DOWNTIME_MINUTES,
  };
}

function methodCopyFor(method: WakeMethod, codeWaits: boolean): MethodCopy {
  const saved = METHOD_COPY[method];
  // A returning scan user already has a code: no "set up your code" today. Without one, a
  // code can't be set while the apps are asleep (`getScanEditRefusal`), so one finishing
  // setup at night (`codeWaits`) can't do it "today": the first morning falls back to steps
  // (`methodInUse`) and the code waits for the day after it.
  // A place is the same: picked only while the apps are awake (`getPlaceEditRefusal`).
  const setUp = method === 'scan' ? getScanCode() !== null : method === 'place' ? getMorningPlace() !== null : null;
  const copy: MethodCopy =
    setUp === null
      ? saved
      : setUp
        ? { ...saved, morning: SET_UP_MORNING[method as 'scan' | 'place'] }
        : codeWaits
          ? { ...saved, morning: WAITING_MORNING[method as 'scan' | 'place'] }
          : saved;
  // Written for the default 200 steps, 10 push-ups and Step away's 30 steps and 1 h; a rerun keeps
  // the ones set in Routine. Step away's numbers are only in its own copy.
  const { steps: goal, reps, pullups, bench, downtimeSteps, downtimeMinutes } = morningGoals();
  const away = method === 'downtime';
  if (
    goal === 200 &&
    reps === DEFAULT_PUSHUP_GOAL &&
    pullups === DEFAULT_PULLUP_GOAL &&
    bench === DEFAULT_BENCH_GOAL &&
    (!away || (downtimeSteps === DEFAULT_DOWNTIME_STEPS && downtimeMinutes === DEFAULT_DOWNTIME_MINUTES))
  )
    return copy;
  const swap = <T,>(value: T): T => {
    if (typeof value === 'string') {
      if (away)
        return value
          .replace(/\b30 steps\b/g, `${downtimeSteps} steps`)
          .replace(/\b1 h\b/g, minutesLabel(downtimeMinutes))
          .replace(/\ban hour\b/g, minutesLabel(downtimeMinutes))
          .replace(/^An hour\b/, minutesLabel(downtimeMinutes)) as T;
      return value
        .replace(/\b200\b/g, String(goal))
        .replace(/\b10 push-ups\b/g, `${reps} push-ups`)
        .replace(/\b5 pull-ups\b/g, `${pullups} pull-ups`)
        .replace(/\b10 bench reps\b/g, `${bench} bench reps`)
        .replace(/\b(bench|benched) 10 reps\b/g, `$1 ${bench} reps`) as T;
    }
    if (Array.isArray(value)) return value.map(swap) as T;
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)])) as T;
    return value;
  };
  return swap(copy);
}

/**
 * New Year week, January 1–9 (D8 in docs/ONBOARDING_OPTIMIZATION.md): date-gated copy, never
 * a discount. Commitment devices sell best at a fresh start (stickK sign-ups jump 145% at New
 * Year, Dai, Milkman & Riis 2014), and January cohorts refund more, so a sale would cost
 * twice. Copy from docs/onboarding-optimization/05-audience-reviews.md §12. Preview with
 * `?newyear=1`.
 */
export function isNewYearWeek(now = new Date()): boolean {
  return now.getMonth() === 0 && now.getDate() <= 9;
}

/**
 * `founder`: why Locturne exists, in the maker's own words. Not Loc: plain, first person.
 * Luke's own story (2026-10-26); only true things go here.
 */
export const FOUNDER = {
  eyebrow: 'From the person who made this',
  lines: [
    'Hi, I’m Luke. I’m a student, and I made Locturne.',
    'Most mornings started on my phone in bed. Only 15 minutes, but starting the day doing nothing set the tone for the rest of it.',
    'So I built Locturne, your apps stay asleep until you’re up, so your day starts with action, not a screen.',
  ],
  sign: 'Luke',
};

/**
 * The chapter break before the setup (`build`). The first time they see Loc, so he says hello
 * (user 2026-10-28). Every branch sets up the morning next (`method`), so every branch says so.
 */
export const BUILD: Record<Pain, string> = {
  all: 'Hi, I’m Loc.\nLet’s set up your mornings.',
  morning: 'Hi, I’m Loc.\nLet’s set up your mornings.',
  night: 'Hi, I’m Loc.\nLet’s set up your mornings.',
  overall: 'Hi, I’m Loc.\nLet’s set up your mornings.',
};

export const NEW_YEAR = {
  hello: { head: 'New year. Same bed.', sub: 'I’m Loc. I don’t do resolutions. I do locks.' },
  commit: 'The deal for',
  plans: 'No sale. I’m too tired for a sale.',
  armed: 'Armed. First night of the year. Don’t make it weird.',
};
