/**
 * Product analytics: the event list, and the privacy rules every event passes through.
 * docs/ANALYTICS.md has the funnels and retention views built on these events.
 *
 * This file is pure (no React Native), so lib code and tests can call `track` freely.
 * `analytics-start.ts` plugs PostHog in at startup; until then, and in builds without a
 * key, events queue briefly and are dropped.
 *
 * What may never be sent (web/public/privacy.html, docs/app-store/PRIVACY_LABELS.md):
 * - which apps were picked (only how many);
 * - step counts, poses or altitude (only the method and the outcome);
 * - an exact age (only a bracket), and nothing at all once someone says they're under 13;
 * - bedtime and wake times, or anything from the Screen Time extensions.
 */
import type { WakeMethod } from './routine.ts';

/** Bump when the onboarding changes enough that old and new funnels shouldn't be mixed. */
export const ONBOARDING_VERSION = '2026-10-26';

export type AgeBracket = '13-17' | '18-24' | '25-34' | '35+';
export type ProofKindEvent = WakeMethod | 'pass' | 'emergency';
export type NightVerdictEvent = 'onTime' | 'late' | 'missed' | 'noShield';

type Value = string | number | boolean | null;

/** Every event and its properties. Add new ones here, so the list stays the one place to read. */
export type Events = {
  /* Onboarding */
  onboarding_started: { rerun: boolean; entry_step: string };
  /** `ms_on_previous` is how long the previous step was open: where people stall. */
  onboarding_step_viewed: {
    step: string;
    step_index: number;
    depth: number;
    editing: boolean;
    previous_step: string | null;
    ms_on_previous: number | null;
  };
  onboarding_answered: { question: string; answer: Value };
  onboarding_exited: { step: string; depth: number; setup_saved: boolean; saw_paywall: boolean };
  /**
   * `entitled`: already subscribed when the flow opened, so it finished without a purchase or a
   * Restore. An Ask to Buy approval after the paywall closed sends no `onboarding_completed`
   * (the setup was saved when it went pending); it's `purchase_result` with `page: later`.
   */
  onboarding_completed: { via: 'purchase' | 'restore' | 'entitled'; depth: number };
  screen_time_access: { result: 'granted' | 'denied' };
  apps_picked: { count: number };
  walk_started: Record<string, never>;
  walk_finished: { result: 'done' | 'denied' | 'unavailable'; seconds: number };
  motion_access: { result: 'granted' | 'denied' | 'unavailable' };
  alarm_access: { result: 'on' | 'off' | 'denied'; sound: string };
  paywall_viewed: { page: string; exit_arm: string | null; prices_loaded: boolean; trial_days: number | null };
  offers_failed: Record<string, never>;
  purchase_started: { target: string; page: string };
  purchase_result: { target: string; page: string; status: 'purchased' | 'pending' | 'failed' | 'cancelled' };
  restore_result: { found: boolean; step: string };
  /** Under 18 on the plans page tapped "Ask a parent": `shared` once the share sheet sent it somewhere. */
  ask_parent: { result: 'shared' | 'dismissed' | 'failed'; plan: string };
  /** The first-goal page before the paywall (prep 8): how many locked nights they committed to. */
  first_goal: { nights: number };
  night_armed: { status: string; reason: string | null; now: boolean };

  /* The app, after onboarding: retention and whether the product works */
  morning_unlocked: {
    method: ProofKindEvent;
    /** Minutes after morning start, bucketed (`afterStartBucket`): never the exact time. */
    after_start: string;
    /** How many mornings this install has proved, counting this one (up to 30 kept). */
    morning_number: number;
  };
  /** `phase`: 'morning' for a morning pass, else the lock's phase when a night or Block now pass ran. */
  pass_used: { passes_left: number; phase: string; paused_night: boolean; ended_block_now: boolean; woke_schedules: number; woke_limits: number };
  night_checked: { verdict: NightVerdictEvent; late_by_minutes: number | null };
  notifications_permission: { granted: boolean };
  notification_opened: { kind: string };

  /* The cancel flow (features/cancel): which step loses them, and what saves them */
  cancel_flow_step: { step: string; reason: string | null; preview: boolean };
  cancel_flow_ended: { outcome: 'kept' | 'helped' | 'claimed_offer' | 'to_apple'; reason: string | null; offer_shown: boolean; preview: boolean };
};

export type EventName = keyof Events;

/** What `analytics-start.ts` provides. Tests can pass a fake. */
export type AnalyticsSink = {
  capture(event: string, properties: Record<string, Value>): void;
  screen(name: string): void;
  /** Sent with every later event, and kept across launches. */
  register(properties: Record<string, Value>): void;
  /** Person properties, for cohorts ("trial starters whose method is dance"). */
  setPerson(properties: Record<string, Value>): void;
  optOut(): void;
};

/** Events tracked before startup finished. Kept short: startup is synchronous today. */
const QUEUE_MAX = 50;
let sink: AnalyticsSink | null = null;
let queue: ((s: AnalyticsSink) => void)[] = [];
let stopped = false;
let eligibilityHandler: ((allowed: boolean) => void) | null = null;

function reportEligibility(allowed: boolean): void {
  try { eligibilityHandler?.(allowed); } catch { /* Analytics startup must not interrupt onboarding. */ }
}

/** Startup waits for the existing age answer; nothing initializes a network SDK before it. */
export function setAnalyticsEligibilityHandler(handler: (allowed: boolean) => void): void {
  eligibilityHandler = handler;
  if (stopped) reportEligibility(false);
}

function send(call: (s: AnalyticsSink) => void): void {
  if (stopped) return;
  if (sink) {
    try {
      call(sink);
    } catch {
      // Analytics must never break the app.
    }
  } else if (queue.length < QUEUE_MAX) queue.push(call);
}

export function setAnalyticsSink(next: AnalyticsSink | null): void {
  sink = next;
  const waiting = queue;
  queue = [];
  if (stopped) {
    try {
      next?.optOut();
    } catch {
      // Privacy remains stopped locally even if the SDK is unavailable.
    }
    return;
  }
  if (next) waiting.forEach(send);
}

export function track<E extends EventName>(event: E, properties: Events[E]): void {
  if (!stopped && event === 'onboarding_answered') {
    const answer = properties as Events['onboarding_answered'];
    if (answer.question === 'age_bracket' && ['13-17', '18-24', '25-34', '35+'].includes(String(answer.answer))) {
      reportEligibility(true);
    }
  }
  send((s) => s.capture(event, properties as Record<string, Value>));
}

export function trackScreen(name: string): void {
  send((s) => s.screen(name));
}

export function registerProperties(properties: Record<string, Value>): void {
  send((s) => s.register(properties));
}

export function setPersonProperties(properties: Record<string, Value>): void {
  send((s) => s.setPerson(properties));
}

/**
 * Someone said they're under 13. Stop collecting for this install, for good (COPPA,
 * docs/TEEN_ACCOUNTS.md): PostHog keeps the opt-out across launches.
 */
export function stopForChild(): void {
  reportEligibility(false);
  send((s) => s.optOut());
  stopped = true;
  queue = [];
}

/** Finish SDK startup after storage loads, without racing an under-13 opt-out. */
export function finishAnalyticsStartup(client: {
  optedOut: boolean;
  getDistinctId(): string;
  optOut(): void;
  link(id: string): void;
}): void {
  if (stopped) {
    // The SDK may have queued optOut behind its ready callback, and storage loading may
    // have restored an old event queue. Repeat the purge now that storage is ready.
    client.optOut();
  } else if (!client.optedOut) {
    client.link(client.getDistinctId());
  }
}

/** For tests. */
export function resetAnalytics(): void {
  sink = null;
  queue = [];
  stopped = false;
  eligibilityHandler = null;
}

/** Lifecycle auto-capture includes arbitrary incoming deep links; those never leave the phone. */
export function redactAnalyticsUrls<T extends { properties?: Record<string, unknown> }>(event: T | null): T | null {
  if (!event?.properties) return event;
  const properties = { ...event.properties };
  for (const key of ['url', '$current_url', '$referrer']) delete properties[key];
  return { ...event, properties };
}

export function ageBracket(age: number): AgeBracket | null {
  if (age < 13) return null;
  if (age < 18) return '13-17';
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  return '35+';
}

/** The onboarding answers that may leave the phone, and the question each step asks. */
type QuizAnswers = {
  pain?: string;
  nightFeel?: string;
  worstTime?: string;
  nightMinutes?: number;
  nightsPerWeek?: number;
  morningMinutes?: number;
  found?: string;
  age?: number;
  timeBack?: string;
  method?: string;
  alarm?: string;
};

const QUESTION_FOR_STEP: Record<string, keyof QuizAnswers> = {
  pain: 'pain',
  'night-feel': 'nightFeel',
  'worst-time': 'worstTime',
  'night-minutes': 'nightMinutes',
  'nights-per-week': 'nightsPerWeek',
  'morning-minutes': 'morningMinutes',
  found: 'found',
  age: 'age',
  'time-back': 'timeBack',
  method: 'method',
  alarm: 'alarm',
};

/**
 * The answer given on `step`, ready to send, or null when the step asks nothing (or nothing
 * that may be sent). Age goes as a bracket, and not at all under 13.
 */
export function answerFor(step: string, answers: QuizAnswers): { question: string; answer: Value } | null {
  const question = QUESTION_FOR_STEP[step];
  if (!question) return null;
  const value = answers[question];
  if (value === undefined) return null;
  if (question === 'age') {
    const bracket = ageBracket(value as number);
    return bracket ? { question: 'age_bracket', answer: bracket } : null;
  }
  return { question, answer: value };
}

/**
 * Answers worth having on every later event, so a paywall or an unlock can be split by them
 * ("conversion by where they found us", "retention by wake-up method").
 */
export const SUPER_QUESTIONS = new Set(['pain', 'found', 'method', 'age_bracket', 'timeBack']);
