/**
 * How a trial's end is named for the reminder notification (notifications.ts). Home used to say it
 * too in the last two days (B4); that's gone (user 2026-11-11): the notification reminds, and
 * Settings → Subscription manages. Pure, so it runs in tests.
 */

/** Before this hour, an end belongs to the night before (as schedule-copy.ts says "Tonight"). */
const NIGHT_ENDS_BEFORE_HOUR = 5;

/**
 * Pure: the day a trial ends, as people count days. A trial started after midnight ends in the
 * small hours a week later: "Sunday" then would read as a day more than there is, so it's
 * "Saturday night".
 */
export function trialEndDay(ends: Date): { day: Date; night: boolean } {
  if (ends.getHours() >= NIGHT_ENDS_BEFORE_HOUR) return { day: ends, night: false };
  return { day: new Date(ends.getFullYear(), ends.getMonth(), ends.getDate() - 1, 12), night: true };
}

/** The reminder lands this many days before the trial ends (notifications.ts re-exports it). */
export const REMIND_DAYS_BEFORE = 2;

/**
 * Pure: the dates the plans page promises before a trial starts today: when the free week ends
 * and which day the reminder lands. Same rule as `planTrialReminder`: local noon, at least
 * `REMIND_DAYS_BEFORE` days before the end, so started after noon it's that day, before noon the
 * day before.
 */
export function trialTimeline(now: Date, trialDays: number): { ends: Date; remind: Date } {
  const ends = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);
  const latest = new Date(ends.getTime() - REMIND_DAYS_BEFORE * 24 * 60 * 60 * 1000);
  const remind = new Date(latest.getFullYear(), latest.getMonth(), latest.getDate() - (latest.getHours() < 12 ? 1 : 0), 12);
  return { ends, remind };
}

/** "Dec 4": the short date the plans page uses. */
export const shortMonthDay = (date: Date) => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
