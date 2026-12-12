'use no memo';
// Rendered from onboarding-flow like paywall.tsx (it reads the App Group during render), so kept out of the compiler too.

/*
 * Ten free-trial-first paywalls, candidates for `plans`. Review only: `?pw=N` on /onboarding, compared side by side
 * in tools/paywall-versions-lab. Second set (user 2026-12-01: the first "feels homemade"): each one is a close copy
 * of a real app's trial paywall from Mobbin (Blinkist, Headspace, Mimo, 5 Minute Journal, Vocabulary, Strava,
 * Copilot, Brilliant, pillowtalk, Mesh/Nibble), laid out as theirs in Locturne's sky, colours and type.
 * Every price and trial string comes from the store's offers, never a constant.
 *
 * App Review 3.1.2(c) (rejected 2026-11-16): the billed amount is the most conspicuous pricing element. Where a
 * reference makes the monthly figure big, it's flipped: the yearly billed price is the big one, per month small.
 * Every version keeps the dated terms under the button (renews automatically, cancel anytime) and the legal links.
 * Nothing copied that isn't true for Locturne: no laurels, stars, testimonials or user counts.
 */

import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Switch, View, type StyleProp, type TextStyle } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { Reveal, WordsIn } from '@/components/motion';
import { Text } from '@/components/text';

import { PrimaryButton, TextButton } from '@/components/buttons';
import { track } from '@/lib/analytics';
import * as haptic from '@/lib/haptics';
import { perMonth } from '@/lib/purchases';
import { REMIND_DAYS_BEFORE, shortMonthDay, trialTimeline } from '@/lib/trial-notice';
import { Gap, Nocturne, Space, Type } from '@/theme';

import { isMinor, methodCopy, painHeadline, parentMessage } from '../content';
import { formatWhen } from '../estimate';
import type { StepContext, StepView } from '../steps';
import { AMOUNT_BLUE, page, Voice } from '../ui';
import { datedTerms, LegalLinks, UnderCta } from './paywall';

export const PAYWALL_VERSIONS: { name: string; idea: string }[] = [
  { name: 'After Blinkist', idea: 'Title with the free days in blue over a short bar, "How your free trial works:" dated rail, price block, "Cancel anytime".' },
  { name: 'After Headspace', idea: '"How your trial works", price line under it, Annual/Monthly switch, Today / in 5 days / in 7 days rail, "Try for $0.00".' },
  { name: 'After Mimo', idea: '"The first week of Locturne is on us", check/bell/star rail, "Try 7 days free, then $59.99/year" over the button.' },
  { name: 'After 5 Minute Journal', idea: 'Icon-tile timeline, the Annual card ticked with a BEST VALUE chip, "More subscription plans", "NO PAYMENT NOW".' },
  { name: 'After Vocabulary', idea: 'Timeline inside one card, first step done and struck through, dated steps, "Reminder before trial ends" switch on.' },
  { name: 'After Strava', idea: '"Try it for 7 days free", short rail, then "What you’ll unlock" list, "You won’t be charged until …" footer.' },
  { name: 'After Copilot (picked)', idea: '"Try it for 7 days free", rail timeline, one ticked plan card with a per-month tab. Live paywall; Monthly via "All plans".' },
  { name: 'After Brilliant', idea: '"How your free trial works" with one word in blue, rail with a short blue segment, "Start my free week".' },
  { name: 'After pillowtalk', idea: 'Lowercase, left-aligned, big ticked/bell/star nodes, price line over the button, "view all plans".' },
  { name: 'After Mesh / Nibble', idea: 'Minimal: TODAY / DAY 5 / DAY 7 tags beside short lines, price in caps over the button, "More plan options".' },
  { name: 'Monthly A: All plans link', idea: 'Copilot’s own: an "All plans" link under the card shows a Monthly card beneath it.' },
  { name: 'Monthly B: Two cards', idea: 'Both plans always shown: the ticked yearly card with its tab, a slimmer Monthly card under it.' },
  { name: 'Monthly C: Switch on top', idea: 'A Yearly | Monthly switch above the card (Headspace); the card shows the plan picked.' },
  { name: 'Monthly D: Small row', idea: 'One quiet radio row under the card: "Monthly, no free trial · $9.99/mo".' },
  { name: 'Monthly E: Change on the card', idea: 'The card carries a "Change" pill instead of the tick; tapping it swaps between Yearly and Monthly.' },
];

/** The version `plans` shows (user picked 2026-12-01). */
export const LIVE_PAYWALL = 7;

type Plan = 'annual' | 'monthly';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The page's dates and strings, from the store's offers and the answers. */
function facts(ctx: StepContext) {
  const offers = ctx.offers!;
  const trialDays = offers.annual.trialDays;
  const timeline = trialDays ? trialTimeline(new Date(), trialDays) : null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Which day of the free week, counting today as day 1, as the references' "DAY 5".
  const dayOf = (d: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - today.getTime()) / DAY_MS) + 1;
  const inDays = (d: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - today.getTime()) / DAY_MS);
  const method = methodCopy(ctx.answers.method ?? 'steps');
  return {
    trialDays,
    annual: offers.annual.priceString,
    monthly: offers.monthly.priceString,
    annualPerMonth: perMonth(offers.annual),
    ends: timeline ? shortMonthDay(timeline.ends) : '',
    remind: timeline ? shortMonthDay(timeline.remind) : '',
    remindDay: timeline ? dayOf(timeline.remind) : 0,
    endsDay: timeline ? dayOf(timeline.ends) : 0,
    remindIn: timeline ? inDays(timeline.remind) : 0,
    endsIn: timeline ? inDays(timeline.ends) : 0,
    bed: formatWhen(ctx.answers.bedtime),
    wakeLine: method.check.replace(/^Awake again\s*/, ''),
  };
}
type Facts = ReturnType<typeof facts>;

export function trialPaywallVersion(ctx: StepContext, n: number): StepView {
  const f = facts(ctx);
  if (!f.trialDays) return noTrial(ctx, f);
  const build = BUILDERS[n - 1] ?? BUILDERS[0];
  return build(ctx, f);
}

const BUILDERS: ((ctx: StepContext, f: Facts) => StepView)[] = [
  // 1. Blinkist: left title with the free days in colour, a short bar under it, "How your free trial works:", a dated
  // rail with one emoji-like glyph per step, the price block centred over the button.
  (ctx, f) => ({
    body: (
      <View style={[page.top, styles.left]}>
        <Text style={[styles.titleLeft, styles.titleBold]}>
          {'Try Locturne '}
          <Text style={styles.accent}>{`free for ${f.trialDays} days.`}</Text>
        </Text>
        <View style={styles.titleBar} />
        <Text style={styles.howLabel}>How your free trial works:</Text>
        <Rail
          style="glyph"
          steps={[
            { icon: 'checkmark.circle.fill', title: 'Today – Free trial starts', text: `Full access. Your apps go to sleep at ${f.bed}.` },
            { icon: 'bell.fill', title: `${f.remind} – Reminder`, text: 'I’ll let you know your free week is ending.' },
            { icon: 'moon.stars.fill', title: `${f.ends} – You’re a member`, text: 'Your trial ends unless you cancel.' },
          ]}
        />
        <View style={styles.fill} />
        <Reveal rise style={styles.stretchCenter}>
          <Text style={styles.priceSmall}>{`${f.trialDays} days free, then`}</Text>
          <Text style={styles.priceBig}>{`${f.annual} / year`}</Text>
          <Text style={styles.priceSmall}>{`That’s ${f.annualPerMonth} a month`}</Text>
        </Reveal>
        <View style={styles.gapM} />
        <Assure icon="checkmark.shield" text="Cancel anytime. Secure with App Store." />
      </View>
    ),
    footer: <Footer ctx={ctx} f={f} plan="annual" label={`Start your free ${f.trialDays}-day trial`} />,
  }),

  // 2. Headspace (without its illustration): centred title, the price line under it, Annual | Monthly, a rail with a
  // coloured track, "Try for $0.00", "Cancel anytime in the App Store".
  (ctx, f) => {
    const plan = ctx.answers.plan;
    const trial = plan === 'annual';
    return {
      body: (
        <View style={page.top}>
          <Text style={[styles.titleCenter]}>How your trial works</Text>
          <Text style={styles.subCenter}>
            {trial ? (
              <>
                {`First ${f.trialDays} days free, then `}
                <Text style={styles.subPrice}>{`${f.annual}/year`}</Text>
                {` (${f.annualPerMonth}/month)`}
              </>
            ) : (
              <Text style={styles.subPrice}>{`${f.monthly}/month, no free trial`}</Text>
            )}
          </Text>
          <View style={styles.gapM} />
          <Segment ctx={ctx} options={[['annual', 'Annual'], ['monthly', 'Monthly']]} small />
          <View style={styles.gapL} />
          {trial ? (
            <Rail
              style="track"
              steps={[
                { icon: 'lock.open.fill', title: 'Today', text: `Your apps go to sleep at ${f.bed}, and back ${f.wakeLine}.` },
                { icon: 'bell.fill', title: `In ${f.remindIn} days`, text: 'I’ll send you a reminder that your trial is ending soon.' },
                { icon: 'star.fill', title: `In ${f.endsIn} days`, text: `You’ll be charged ${f.annual}/year. Cancel anytime before.` },
              ]}
            />
          ) : null}
          <View style={styles.fill} />
          <Text style={styles.priceBig}>{trial ? `${f.annual}/year` : `${f.monthly}/month`}</Text>
          <Text style={styles.assureCenter}>Cancel anytime in the App Store</Text>
        </View>
      ),
      footer: <Footer ctx={ctx} f={f} plan={plan} label={trial ? 'Try for $0.00' : 'Subscribe'} />,
    };
  },

  // 3. Mimo: centred bold title, a rail of filled nodes (check, bell, star), "Try 7 days free, then $59.99/year" over
  // the button, "No charges yet" under it.
  (ctx, f) => ({
    body: (
      <View style={page.top}>
        <Text style={[styles.titleCenter, styles.titleBold]}>The first week of Locturne is on us</Text>
        <View style={styles.gapXL} />
        <Rail
          style="nodes"
          steps={[
            { icon: 'checkmark', title: 'Today', text: `Full access. Your apps sleep at ${f.bed}.` },
            { icon: 'bell.fill', title: `In ${f.remindIn} days`, text: 'Get a reminder about when your free trial ends.' },
            { icon: 'star.fill', title: `In ${f.endsIn} days`, text: 'Your subscription starts, unless you cancel anytime before.' },
          ]}
        />
        <View style={styles.fill} />
        <Text style={styles.priceSmallCenter}>{`Try ${f.trialDays} days free, then`}</Text>
        <Text style={styles.priceBig}>
          {`${f.annual}/year`}
          <Text style={styles.priceAside}>{` (${f.annualPerMonth}/month)`}</Text>
        </Text>
      </View>
    ),
    footer: <Footer ctx={ctx} f={f} plan="annual" label={`Start my ${f.trialDays}-day free trial`} />,
  }),

  // 4. 5 Minute Journal: a big title, timeline of rounded icon tiles with the day over the glyph, the Annual card
  // ticked with a BEST VALUE chip, "More subscription plans" beside nothing, button, "NO PAYMENT NOW".
  (ctx, f) => ({ body: <FiveMinute ctx={ctx} f={f} />, footer: <Footer ctx={ctx} f={f} plan={ctx.answers.plan} label={`Start your ${f.trialDays} days free trial`} /> }),

  // 5. Vocabulary: centred title + "You won't be charged anything today", the timeline in one card with a done step
  // struck through, a "Reminder before trial ends" switch row, a big button.
  (ctx, f) => ({ body: <VocabularyPage f={f} />, footer: <Footer ctx={ctx} f={f} plan="annual" label={`Start ${f.trialDays}-day free trial now`} /> }),

  // 6. Strava: left "Try it for 7 days free", a short rail, then "What you'll unlock", the dated charge under the button.
  (ctx, f) => ({
    body: (
      <View style={[page.top, styles.left]}>
        <Text style={[styles.titleLeft, styles.titleBold]}>{`Try it for ${f.trialDays} days free`}</Text>
        <View style={styles.gapL} />
        <Rail
          style="dark"
          compact
          steps={[
            { icon: 'lock.open.fill', title: 'Today', text: 'Unlock every Locturne feature.' },
            { icon: 'bell.fill', title: `In ${f.remindIn} days`, text: 'We’ll remind you that your free trial is ending soon.' },
            { icon: 'calendar', title: `In ${f.endsIn} days`, text: `Your yearly plan begins. You’ll be charged ${f.annual}.` },
          ]}
        />
        <Text style={[styles.titleLeft, styles.sectionTitle]}>What you’ll unlock</Text>
        <Unlock icon="moon.zzz.fill" eyebrow="Nights and mornings" text={`Apps asleep at ${f.bed}, back ${f.wakeLine}.`} />
        <View style={styles.fill} />
        <Text style={styles.priceBig}>{`${f.annual}/year`}</Text>
        <Text style={styles.priceSmallCenter}>{`from ${f.ends} · ${f.annualPerMonth}/month`}</Text>
      </View>
    ),
    footer: <Footer ctx={ctx} f={f} plan="annual" label="Start free trial" />,
  }),

  // 7. Copilot (picked 2026-12-01, user: titled "Try it for 7 days free"): the live paywall. Monthly is the
  // "Monthly, no free trial" row under the card (picked 2026-12-01 from draft 14); 11–15 are the other ways to it.
  (ctx, f) => copilot(ctx, f, 'row'),

  // 8. Brilliant: left serif-weight title with one word in colour, rail with a short coloured segment, button.
  (ctx, f) => ({
    body: (
      <View style={page.top}>
        <Text style={styles.titleCenter}>
          {'How your '}
          <Text style={styles.accent}>Locturne</Text>
          {'\nfree trial works'}
        </Text>
        <View style={styles.gapXL} />
        <Rail
          style="segment"
          steps={[
            { icon: 'lock.open.fill', title: 'Today', text: `Get every night and morning. Your apps sleep at ${f.bed}.` },
            { icon: 'bell.fill', title: `In ${f.remindIn} days`, text: 'Get a reminder that your trial is about to end.' },
            { icon: 'creditcard.fill', title: `In ${f.endsIn} days`, text: `You’re charged ${f.annual}/year; cancel anytime before ${f.ends}.` },
          ]}
        />
        <View style={styles.fill} />
        <Text style={styles.priceBig}>{`${f.annual}/year`}</Text>
        <Text style={styles.priceSmallCenter}>{`after ${f.trialDays} days free · ${f.annualPerMonth}/month`}</Text>
      </View>
    ),
    footer: <Footer ctx={ctx} f={f} plan="annual" label="Start my free week" />,
  }),

  // 9. pillowtalk: lowercase, left, big filled nodes, the price line centred over the button, "view all plans".
  (ctx, f) => ({ body: <PillowPage ctx={ctx} f={f} />, footer: <Footer ctx={ctx} f={f} plan={ctx.answers.plan} label="continue" /> }),

  // 10. Mesh / Nibble: minimal. Date-tag tiles (TODAY / DAY 5 / DAY 7) beside short lines, the price in caps over the
  // button, "More plan options" under it.
  (ctx, f) => ({ body: <MeshPage ctx={ctx} f={f} />, footer: <Footer ctx={ctx} f={f} plan={ctx.answers.plan} label="Start Free Trial" /> }),
  // 11–15: the picked Copilot page (7) with five ways to switch to Monthly (user 2026-12-01).
  (ctx, f) => copilot(ctx, f, 'all-plans'),
  (ctx, f) => copilot(ctx, f, 'stacked'),
  (ctx, f) => copilot(ctx, f, 'segment'),
  (ctx, f) => copilot(ctx, f, 'row'),
  (ctx, f) => copilot(ctx, f, 'change'),
];

/* ---------- stateful pages (4, 5, 9, 10) ---------- */

function FiveMinute({ ctx, f }: { ctx: StepContext; f: Facts }) {
  const [more, setMore] = useState(ctx.answers.plan === 'monthly');
  const plan = ctx.answers.plan;
  const pick = (p: Plan) => {
    if (plan === p) return;
    haptic.tap();
    ctx.set('plan', p);
  };
  return (
    <View style={page.top}>
      <Text style={styles.titleCenter}>How your free trial works</Text>
      <View style={styles.gapL} />
      <View style={styles.tiles}>
        {[
          { tag: 'TODAY', icon: 'lock.open.fill', title: 'Today', text: `Your nights start: apps asleep at ${f.bed}.` },
          { tag: `DAY ${f.remindDay}`, icon: 'bell.fill', title: `In ${f.remindIn} Days`, text: 'You’ll get a reminder that your trial is about to end.' },
          { tag: `DAY ${f.endsDay}`, icon: 'checkmark.seal.fill', title: `In ${f.endsIn} Days`, text: 'Full access continues. Cancel anytime before.' },
        ].map((s, i, all) => (
          <View key={s.tag} style={styles.tileRow}>
            <View style={styles.tileCol}>
              <View style={styles.tile}>
                <Text style={styles.tileTag}>{s.tag}</Text>
                <SymbolView name={sym(s.icon)} size={18} tintColor={Nocturne.text} />
              </View>
              {i < all.length - 1 ? <View style={styles.tileLine} /> : null}
            </View>
            <View style={styles.flex1}>
              <Text style={styles.stepTitleBig}>{s.title}</Text>
              <Text style={styles.stepText}>{s.text}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.fill} />
      <Pressable style={[styles.planCard, plan === 'annual' && styles.planCardOn, styles.planRow]} onPress={() => pick('annual')} accessibilityRole="radio" accessibilityState={{ checked: plan === 'annual' }}>
        <View style={styles.flex1}>
          <View style={styles.chip}>
            <Text style={styles.chipText}>BEST VALUE</Text>
          </View>
          <Text style={styles.planName}>Annual</Text>
          <Text style={styles.priceCard} numberOfLines={1} adjustsFontSizeToFit>{`${f.annual}/year`}</Text>
          <Text style={styles.planFine}>{`${f.annualPerMonth} per month, billed yearly, ${f.trialDays} days free`}</Text>
        </View>
        <Check on={plan === 'annual'} />
      </Pressable>
      {more ? (
        <Pressable style={[styles.planCard, plan === 'monthly' && styles.planCardOn, styles.planRow, styles.gapTopS]} onPress={() => pick('monthly')} accessibilityRole="radio" accessibilityState={{ checked: plan === 'monthly' }}>
          <View style={styles.flex1}>
            <Text style={styles.planName}>{`Monthly — ${f.monthly}`}</Text>
            <Text style={styles.planFine}>Billed monthly, no free trial</Text>
          </View>
          <Check on={plan === 'monthly'} />
        </Pressable>
      ) : null}
      <View style={styles.linksRow}>
        <Text style={styles.linkSmall}>NO PAYMENT NOW</Text>
        {!more ? (
          <Text style={styles.linkSmall} onPress={() => setMore(true)} accessibilityRole="button">
            More subscription plans ›
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function VocabularyPage({ f }: { f: Facts }) {
  const [remind, setRemind] = useState(true);
  return (
    <View style={page.top}>
      <Text style={[styles.titleCenter, styles.titleBold]}>How your free trial works</Text>
      <Text style={styles.subCenter}>You won’t be charged anything today</Text>
      <View style={styles.gapL} />
      <View style={[styles.card, styles.stretch]}>
        <Rail
          style="pill"
          steps={[
            { icon: 'checkmark', title: 'Set up your nights', text: 'Bedtime, mornings and your apps, done.', done: true },
            { icon: 'lock.open.fill', title: 'Today – Free trial starts', text: `Full access, free for ${f.trialDays} days.` },
            { icon: 'bell.fill', title: `${f.remind} – Trial reminder`, text: 'To let you know it’s ending soon.' },
            { icon: 'crown.fill', title: `${f.ends} – Become a member`, text: `${f.annual}/year unless you cancel.` },
          ]}
        />
      </View>
      <View style={styles.fill} />
      <View style={[styles.card, styles.switchRow]}>
        <Text style={[styles.flex1, styles.switchText]}>Reminder before trial ends</Text>
        <Switch value={remind} onValueChange={setRemind} trackColor={{ true: AMOUNT_BLUE, false: 'rgba(255,255,255,0.2)' }} thumbColor="#FFFFFF" />
      </View>
      <Text style={styles.priceBig}>{`${f.annual}/year`}</Text>
      <Text style={styles.priceSmallCenter}>{`after ${f.trialDays} days free · ${f.annualPerMonth}/month`}</Text>
    </View>
  );
}

function PillowPage({ ctx, f }: { ctx: StepContext; f: Facts }) {
  const [all, setAll] = useState(ctx.answers.plan === 'monthly');
  const plan = ctx.answers.plan;
  return (
    <View style={[page.top, styles.left]}>
      <Text style={styles.titleLower}>{`how your ${f.trialDays} day free trial works`}</Text>
      <View style={styles.gapXL} />
      <Rail
        style="big"
        lower
        steps={[
          { icon: 'checkmark', title: 'today: unlock all of it', text: `nights from ${f.bed}, mornings back ${f.wakeLine}, passes, the moons.` },
          { icon: 'bell.fill', title: `day ${f.remindDay}: trial reminder`, text: 'we’ll send you a reminder that your trial is ending.' },
          { icon: 'star.fill', title: `day ${f.endsDay}: trial ends`, text: 'you’ll be charged and your subscription will start.' },
        ]}
      />
      <View style={styles.fill} />
      {all ? (
        <View style={styles.stretch}>
          <Segment ctx={ctx} options={[['annual', 'yearly'], ['monthly', 'monthly']]} small />
          <View style={styles.gapM} />
        </View>
      ) : null}
      <Text style={styles.priceSmallCenter}>{plan === 'annual' ? `${f.trialDays}-day free trial, then` : 'monthly, no free trial'}</Text>
      <Text style={styles.priceBig}>
        {plan === 'annual' ? `${f.annual}/year` : `${f.monthly}/month`}
        {plan === 'annual' ? <Text style={styles.priceAside}>{` (~${f.annualPerMonth}/mo)`}</Text> : null}
      </Text>
      {!all ? (
        <Text style={styles.viewAll} onPress={() => setAll(true)} accessibilityRole="button">
          view all plans
        </Text>
      ) : null}
    </View>
  );
}

function MeshPage({ ctx, f }: { ctx: StepContext; f: Facts }) {
  const [more, setMore] = useState(ctx.answers.plan === 'monthly');
  const plan = ctx.answers.plan;
  return (
    <View style={page.top}>
      <Text style={styles.titleCenter}>Free trial guide</Text>
      <View style={styles.gapXL} />
      <View style={styles.stretch}>
        {[
          { tag: 'TODAY', icon: 'lock.open.fill', text: `No payment now. Your apps go to sleep at ${f.bed}.` },
          { tag: `DAY ${f.remindDay}`, icon: 'bell.fill', text: 'Get a reminder about the end date of your free trial.' },
          { tag: `DAY ${f.endsDay}`, icon: 'star.fill', text: `Billed ${f.annual}/year. Cancel in advance to pay nothing.` },
        ].map((s, i, all) => (
          <View key={s.tag} style={styles.tileRow}>
            <View style={styles.tileCol}>
              <View style={styles.tagTile}>
                <View style={styles.tagTop}>
                  <Text style={styles.tagText}>{s.tag}</Text>
                </View>
                <View style={styles.tagBody}>
                  <SymbolView name={sym(s.icon)} size={20} tintColor={Nocturne.text} />
                </View>
              </View>
              {i < all.length - 1 ? <View style={styles.tileLine} /> : null}
            </View>
            <Text style={[styles.flex1, styles.meshText]}>{s.text}</Text>
          </View>
        ))}
      </View>
      <View style={styles.fill} />
      {more ? <Segment ctx={ctx} options={[['annual', 'Yearly'], ['monthly', 'Monthly']]} small /> : null}
      <Text style={styles.capsPrice}>{plan === 'annual' ? `${f.trialDays} days free, then` : 'Monthly, no trial'}</Text>
      <Text style={styles.priceBig}>{plan === 'annual' ? `${f.annual} / year` : `${f.monthly} / month`}</Text>
      {!more ? (
        <Text style={styles.viewAll} onPress={() => setMore(true)} accessibilityRole="button">
          More plan options
        </Text>
      ) : null}
    </View>
  );
}

/* ---------- shared pieces ---------- */

type Step = { icon: string; title: string; text: string; done?: boolean };

/**
 * The trial timeline, in the reference's node style:
 * glyph (Blinkist), track (Headspace), nodes (Mimo), dark (Strava), bar (Copilot), segment (Brilliant),
 * pill (Vocabulary), big (pillowtalk).
 */
function Rail({ steps, style, compact, lower }: { steps: Step[]; style: 'glyph' | 'track' | 'nodes' | 'dark' | 'bar' | 'segment' | 'pill' | 'big'; compact?: boolean; lower?: boolean }) {
  const size = style === 'big' ? 40 : style === 'glyph' ? 26 : style === 'pill' ? 26 : 34;
  return (
    <View style={[styles.rail, style === 'pill' && styles.railPill]}>
      {/* One continuous rail behind the nodes, as the references draw it. */}
      {style === 'track' || style === 'bar' || style === 'segment' || style === 'pill' ? (
        <View pointerEvents="none" style={[styles.track, { left: size / 2 - (style === 'pill' ? 13 : 4), width: style === 'pill' ? 26 : 8 }, style === 'pill' && styles.trackPill]}>
          {style === 'segment' ? <View style={styles.trackSegment} /> : null}
          {style === 'bar' ? <View style={styles.trackBarFill} /> : null}
          {style === 'track' ? <View style={styles.trackTrackFill} /> : null}
          {style === 'pill' ? <View style={styles.trackPillFill} /> : null}
        </View>
      ) : null}
      {steps.map((s, i) => {
        const first = i === 0;
        const node =
          style === 'glyph' ? (
            <SymbolView name={sym(s.icon)} size={22} tintColor={first ? AMOUNT_BLUE : Nocturne.text} />
          ) : (
            <View
              style={[
                styles.node,
                { width: size, height: size, borderRadius: size / 2 },
                (style === 'nodes' || style === 'big') && styles.nodeFilled,
                (style === 'nodes' || style === 'big') && first && styles.nodeFirst,
                style === 'dark' && styles.nodeDark,
                (style === 'track' || style === 'bar' || style === 'segment') && styles.nodeOnTrack,
                style === 'pill' && styles.nodePill,
              ]}
            >
              <SymbolView name={sym(s.icon)} size={style === 'big' ? 18 : style === 'pill' ? 13 : 15} tintColor={(style === 'nodes' || style === 'big') && first ? Nocturne.onCta : Nocturne.text} />
            </View>
          );
        return (
          <View key={s.title} style={styles.railRow}>
            <View style={[styles.railCol, { width: size }]}>
              {node}
              {i < steps.length - 1 && (style === 'glyph' || style === 'nodes' || style === 'dark' || style === 'big') ? (
                <View style={[styles.railLine, style === 'glyph' && styles.railLineThin]} />
              ) : null}
            </View>
            <View style={[styles.flex1, compact ? styles.railTextCompact : style === 'pill' ? styles.railTextPill : styles.railText]}>
              <Text style={[lower ? styles.stepTitleLower : styles.stepTitle, s.done && styles.done]}>{s.title}</Text>
              <Text style={[styles.stepText, s.done && styles.doneText]}>{s.text}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Segment({ ctx, options, small }: { ctx: StepContext; options: [Plan, string][]; small?: boolean }) {
  const plan = ctx.answers.plan;
  return (
    <View accessibilityRole="radiogroup" style={[styles.segments, small && styles.segmentsSmall]}>
      {options.map(([value, label]) => (
        <Pressable
          key={value}
          accessibilityRole="radio"
          accessibilityState={{ checked: plan === value }}
          onPress={() => {
            if (plan === value) return;
            haptic.tap();
            ctx.set('plan', value);
          }}
          style={[styles.segment, plan === value && styles.segmentOn]}
        >
          <Text style={[styles.segmentText, plan === value && styles.segmentTextOn]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Unlock({ icon, eyebrow, text }: { icon: string; eyebrow: string; text: string }) {
  return (
    <View style={styles.unlockRow}>
      <SymbolView name={sym(icon)} size={24} tintColor={Nocturne.text} />
      <View style={styles.flex1}>
        <Text style={styles.unlockEyebrow}>{eyebrow}</Text>
        <Text style={styles.unlockText}>{text}</Text>
      </View>
    </View>
  );
}

function Assure({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={styles.assure}>
      <SymbolView name={sym(icon)} size={15} tintColor={Nocturne.text2} />
      <Text style={styles.assureText}>{text}</Text>
    </View>
  );
}

function Check({ on }: { on: boolean }) {
  return (
    <View style={[styles.check, on && styles.checkOn]}>
      {on ? <SymbolView name={sym('checkmark')} size={14} weight="bold" tintColor={Nocturne.onCta} /> : null}
    </View>
  );
}

/** No trial for this Apple ID: the plain price page, no "free" anywhere. */
function noTrial(ctx: StepContext, f: Facts): StepView {
  return {
    body: (
      <View style={page.top}>
        <Voice text={painHeadline(ctx.answers.pain)} header center />
        <View style={styles.fill} />
        <Text style={styles.priceBig}>{`${f.annual}/year`}</Text>
        <Text style={styles.priceSmallCenter}>{`${f.annualPerMonth}/month, renews automatically`}</Text>
        <View style={styles.fill} />
      </View>
    ),
    footer: <Footer ctx={ctx} f={f} plan="annual" label="Subscribe" />,
  };
}

/** The button, the dated terms under it, Ask a parent under 18, then Terms · Privacy · Restore (as plansStep). */
function Footer({ ctx, f, plan, label }: { ctx: StepContext; f: Facts; plan: Plan; label: string }) {
  const minor = isMinor(ctx.answers.age);
  const trial = plan === 'annual' && f.trialDays;
  const terms = trial ? datedTerms(f.trialDays!, f.annual) : `${plan === 'annual' ? f.annual : f.monthly}/${plan === 'annual' ? 'year' : 'month'}, renews automatically. Cancel anytime.`;
  return (
    <UnderCta extra={minor ? 36 : 0}>
      <PrimaryButton label={trial ? label : 'Subscribe'} disabled={ctx.busy} onPress={() => ctx.buy(plan)} />
      <View style={styles.underCta}>
        <Text style={styles.underCtaText} numberOfLines={3}>
          {terms}
        </Text>
        {minor ? (
          <TextButton
            lead="Under 18?"
            label="Ask a parent"
            onPress={() => textParent(plan, plan === 'monthly' ? { trialDays: null, price: f.monthly, per: 'month' } : { trialDays: f.trialDays, price: f.annual, per: 'year' })}
          />
        ) : null}
        <LegalLinks restore={ctx.restorePurchases} />
      </View>
    </UnderCta>
  );
}

/** As paywall.tsx's: the share sheet with `parentMessage`. */
async function textParent(plan: string, cost: Omit<Parameters<typeof parentMessage>[0], 'url'>): Promise<void> {
  const message = parentMessage({ ...cost, url: StoreReview.storeUrl() ?? null });
  try {
    const result = await Share.share({ message });
    track('ask_parent', { result: result.action === Share.sharedAction ? 'shared' : 'dismissed', plan });
  } catch {
    track('ask_parent', { result: 'failed', plan });
  }
}

const SYMBOLS: Record<string, string> = {
  'lock.open.fill': 'lock_open',
  'bell.fill': 'notifications',
  'creditcard.fill': 'credit_card',
  'moon.zzz.fill': 'bedtime',
  'moon.stars.fill': 'nights_stay',
  'sunrise.fill': 'wb_twilight',
  'ticket.fill': 'confirmation_number',
  'checkmark.circle.fill': 'check_circle',
  'checkmark.seal.fill': 'verified',
  'checkmark.shield': 'verified_user',
  checkmark: 'check',
  'star.fill': 'star',
  'play.fill': 'play_arrow',
  'crown.fill': 'workspace_premium',
  calendar: 'calendar_month',
};
const sym = (ios: string) => ({ ios, android: SYMBOLS[ios] ?? 'circle', web: SYMBOLS[ios] ?? 'circle' }) as never;

/** Big enough to match a page title's "free" (Type.heading is 32/500); bolder, so the price reads first. */
const PRICE_SIZE = 32;
const CARD = { borderRadius: 20, borderCurve: 'continuous', borderWidth: 2, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(255,255,255,0.04)' } as const;
const title: StyleProp<TextStyle> = { color: Nocturne.text, ...Type.heading };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex1: { flex: 1 },
  left: { alignItems: 'stretch' },
  stretch: { alignSelf: 'stretch' },
  stretchCenter: { alignSelf: 'stretch', alignItems: 'center' },
  gapM: { height: Space.m },
  gapL: { height: Space.xl },
  gapXL: { height: Space.xxxl },
  gapTopS: { marginTop: Space.s },

  titleCenter: { ...(title as object), textAlign: 'center', alignSelf: 'stretch' },
  titleLeft: { ...(title as object), textAlign: 'left', alignSelf: 'stretch' },
  titleBold: { fontWeight: '700', letterSpacing: -0.8 },
  titleLower: { color: Nocturne.text, fontSize: 32, lineHeight: 37, fontWeight: '500', letterSpacing: -0.8, textTransform: 'lowercase', alignSelf: 'stretch', paddingRight: Space.xxl },
  accent: { color: AMOUNT_BLUE },
  titleBar: { width: 56, height: 4, borderRadius: 2, backgroundColor: AMOUNT_BLUE, marginTop: Space.m, marginBottom: Space.xl },
  howLabel: { color: Nocturne.text, fontSize: 16, fontWeight: '600', marginBottom: Space.m },
  subCenter: { color: Nocturne.text2, ...Type.headingSub, textAlign: 'center', marginTop: Gap.headline },
  subPrice: { color: Nocturne.text, fontWeight: '700' },
  sectionTitle: { fontSize: 24, lineHeight: 30, fontWeight: '700', marginTop: Space.s, marginBottom: Space.m },

  priceBig: { color: Nocturne.text, fontSize: PRICE_SIZE, lineHeight: PRICE_SIZE + 6, fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center', alignSelf: 'stretch' },
  priceAside: { fontSize: 15, fontWeight: '500', color: Nocturne.text2 },
  priceSmall: { color: Nocturne.text2, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  priceSmallCenter: { color: Nocturne.text2, fontSize: 15, lineHeight: 20, textAlign: 'center', alignSelf: 'stretch', marginTop: Space.xs },
  capsPrice: { color: Nocturne.text2, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', textAlign: 'center', alignSelf: 'stretch', marginTop: Space.m, lineHeight: 18 },
  assure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'stretch' },
  assureText: { color: Nocturne.text2, fontSize: 14, fontWeight: '500' },
  assureCenter: { color: Nocturne.text2, fontSize: 14, textAlign: 'center', alignSelf: 'stretch', marginBottom: Space.xs },
  viewAll: { color: Nocturne.text, opacity: 0.8, fontSize: 15, fontWeight: '600', textAlign: 'center', alignSelf: 'stretch', marginTop: Space.m, textDecorationLine: 'underline' },

  rail: { alignSelf: 'stretch', position: 'relative' },
  railPill: { paddingVertical: Space.s },
  railRow: { flexDirection: 'row', gap: Space.l, zIndex: 1 },
  railCol: { alignItems: 'center' },
  railLine: { width: 2, flex: 1, minHeight: 18, backgroundColor: 'rgba(255,255,255,0.18)', marginVertical: 4 },
  railLineThin: { width: 2, backgroundColor: 'rgba(255,255,255,0.12)' },
  railText: { paddingTop: 4, paddingBottom: Space.xl },
  railTextCompact: { paddingTop: 4, paddingBottom: Space.l },
  railTextPill: { paddingTop: 2, paddingBottom: Space.l },
  track: { position: 'absolute', top: 6, bottom: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  trackPill: { top: 0, bottom: 0 },
  trackSegment: { position: 'absolute', top: 0, left: 0, right: 0, height: 56, backgroundColor: AMOUNT_BLUE },
  trackBarFill: { position: 'absolute', top: 0, left: 0, right: 0, height: '62%', backgroundColor: AMOUNT_BLUE },
  trackTrackFill: { position: 'absolute', top: 0, left: 0, right: 0, height: '70%', backgroundColor: 'rgba(163,189,245,0.45)' },
  trackPillFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(163,189,245,0.35)' },
  node: { alignItems: 'center', justifyContent: 'center', ...CARD },
  nodeFilled: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.22)' },
  nodeFirst: { backgroundColor: Nocturne.text, borderColor: Nocturne.text },
  nodeDark: { backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 0 },
  nodeOnTrack: { backgroundColor: AMOUNT_BLUE, borderColor: AMOUNT_BLUE },
  nodePill: { backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 0 },
  stepTitle: { color: Nocturne.text, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  stepTitleBig: { color: Nocturne.text, fontSize: 20, lineHeight: 25, fontWeight: '600' },
  stepTitleLower: { color: Nocturne.text, fontSize: 20, lineHeight: 25, fontWeight: '500' },
  stepText: { color: Nocturne.text, opacity: 0.75, fontSize: 15, lineHeight: 20, marginTop: 2 },
  done: { textDecorationLine: 'line-through', opacity: 0.85 },
  doneText: { opacity: 0.55 },

  tiles: { alignSelf: 'stretch' },
  tileRow: { flexDirection: 'row', gap: Space.l },
  tileCol: { alignItems: 'center', width: 54 },
  tile: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', gap: 2, ...CARD, borderRadius: 14 },
  tileTag: { color: Nocturne.text2, fontSize: 9, fontWeight: '700', letterSpacing: 0.6 },
  tileLine: { width: 2, flex: 1, minHeight: 16, backgroundColor: 'rgba(255,255,255,0.14)', marginVertical: 4 },
  tagTile: { width: 64, borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  tagTop: { backgroundColor: 'rgba(255,255,255,0.12)', paddingVertical: 3, alignItems: 'center' },
  tagText: { color: Nocturne.text, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  tagBody: { height: 38, alignItems: 'center', justifyContent: 'center' },
  meshText: { color: Nocturne.text, fontSize: 16, lineHeight: 22, paddingTop: 4, paddingBottom: Space.xl },

  card: { ...CARD, paddingHorizontal: Space.l, paddingVertical: Space.s },
  switchRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingVertical: Space.s, marginBottom: Space.m },
  switchText: { color: Nocturne.text, fontSize: 16, fontWeight: '500' },

  planCard: { ...CARD, alignSelf: 'stretch', borderWidth: 2, paddingHorizontal: Space.l, paddingVertical: Space.l },
  planCardOn: { borderWidth: 3, borderColor: Nocturne.text, backgroundColor: 'rgba(255,255,255,0.07)' },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: Space.m },
  planName: { color: Nocturne.text, fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  planPriceLine: { color: Nocturne.text, fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 2 },
  priceCard: { color: Nocturne.text, fontSize: PRICE_SIZE, lineHeight: PRICE_SIZE + 6, fontWeight: '700', fontVariant: ['tabular-nums'] },
  planFine: { color: Nocturne.text2, fontSize: 13, lineHeight: 17, marginTop: 2 },
  chip: { alignSelf: 'flex-start', backgroundColor: 'rgba(163,189,245,0.18)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: Space.s },
  chipText: { color: AMOUNT_BLUE, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: Nocturne.text, borderColor: Nocturne.text },
  linksRow: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: Space.m },
  linkSmall: { color: Nocturne.text2, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  tabWrap: { alignItems: 'flex-end', marginBottom: -2, zIndex: 1 },
  tab: { backgroundColor: Nocturne.text, borderTopLeftRadius: 10, borderTopRightRadius: 10, paddingHorizontal: Space.m, paddingVertical: 4, marginRight: Space.l },
  tabText: { color: Nocturne.onCta, fontSize: 13, fontWeight: '700' },

  unlockRow: { flexDirection: 'row', gap: Space.l, alignItems: 'flex-start', marginBottom: Space.l },
  unlockEyebrow: { color: Nocturne.text2, fontSize: 13, fontWeight: '600' },
  unlockText: { color: Nocturne.text, fontSize: 16, lineHeight: 21, marginTop: 1 },

  segments: { alignSelf: 'center', flexDirection: 'row', ...CARD, borderRadius: 999, padding: 3, gap: 3 },
  segmentsSmall: {},
  segment: { minWidth: 100, height: 36, paddingHorizontal: Space.l, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: Nocturne.text },
  segmentText: { color: Nocturne.text, fontSize: 15, fontWeight: '600' },
  segmentTextOn: { color: Nocturne.onCta },

  // As paywall.tsx: out of the flow, so the button sits where every other page's does.
  underCta: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: Space.s },
  underCtaText: { color: Nocturne.text, opacity: 0.85, fontSize: 12, lineHeight: 15, fontWeight: '600', textAlign: 'center' },
});

/* ---------- the picked page: Copilot, and how Monthly is reached ---------- */

type MonthlyWay = 'all-plans' | 'stacked' | 'segment' | 'row' | 'change';

function copilot(ctx: StepContext, f: Facts, way: MonthlyWay): StepView {
  const plan: Plan = ctx.answers.plan;
  return {
    body: <CopilotPage ctx={ctx} f={f} way={way} />,
    footer: <Footer ctx={ctx} f={f} plan={plan} label={`Start your ${f.trialDays}-day free trial`} />,
  };
}

function CopilotPage({ ctx, f, way }: { ctx: StepContext; f: Facts; way: MonthlyWay }) {
  const plan: Plan = ctx.answers.plan;
  const monthly = plan === 'monthly';
  // "All plans" opens the Monthly card; it stays open while Monthly is the pick.
  const [open, setOpen] = useState(monthly);
  const pick = (next: Plan) => {
    if (next === plan) return;
    haptic.tap();
    ctx.set('plan', next);
  };
  const twoCards = way === 'stacked' || (way === 'all-plans' && open);
  return (
    <View style={page.top}>
      {/* Monthly has no free week: the headline says so rather than promising one (App Review 3.1.2). */}
      {/* Keyed so the new headline comes in again when the plan flips. */}
      <WordsIn
        key={monthly ? 'monthly' : 'trial'}
        text={monthly ? 'Monthly, no free trial' : `Try it for ${f.trialDays} days free`}
        style={[styles.titleCenter, styles.titleBold]}
        header
      />
      <View style={twoCards || way === 'segment' ? cp.gapM : styles.gapL} />
      {/* Layout (user 2026-12-02): the plans always sit right above the button, and the timeline is centred in the
          space between the headline and the plans. Two equal spacers do it on every phone size. */}
      <View style={cp.grow} />
      {way === 'segment' ? (
        <>
          <Segment ctx={ctx} options={[['annual', 'Yearly'], ['monthly', 'Monthly']]} />
          <View style={cp.gapM} />
        </>
      ) : null}
      {/* Monthly has no free week, so its timeline fades back while Monthly is picked. */}
      <Reveal style={monthly ? cp.faded : undefined}>
        <Rail
          style="track"
          compact={twoCards || way === 'segment'}
          steps={[
            { icon: 'play.fill', title: 'Today', text: `Locturne puts your apps to sleep at ${f.bed} and wakes them ${f.wakeLine}.` },
            { icon: 'bell.fill', title: `${REMIND_DAYS_BEFORE} days before`, text: 'You’ll get a reminder that your free trial is about to end.' },
            { icon: 'star.fill', title: `In ${f.endsIn} days`, text: 'Your Locturne subscription begins. Cancel anytime before.' },
          ]}
        />
      </Reveal>
      <View style={cp.grow} />
      <Reveal rise style={styles.stretch}>
        {way === 'segment' ? (
          monthly ? <MonthlyCard f={f} on onPress={() => {}} /> : <YearlyCard f={f} on onPress={() => {}} />
        ) : way === 'change' ? (
          monthly ? (
            <MonthlyCard f={f} on onPress={() => pick('annual')} change />
          ) : (
            <YearlyCard f={f} on onPress={() => pick('monthly')} change />
          )
        ) : (
          <>
            <YearlyCard f={f} on={!monthly} onPress={() => pick('annual')} />
            {twoCards ? (
              <>
                <View style={cp.gapS} />
                <MonthlyCard f={f} on={monthly} onPress={() => pick('monthly')} />
              </>
            ) : null}
            {way === 'row' ? <MonthlyRow f={f} on={monthly} onPress={() => pick(monthly ? 'annual' : 'monthly')} /> : null}
          </>
        )}
        {way === 'all-plans' && !open ? (
          <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={cp.linkHit}>
            <Text style={cp.link}>All plans</Text>
          </Pressable>
        ) : null}
      </Reveal>
    </View>
  );
}

/** Copilot's ticked card: the free week, then the yearly billed price, with the per-month tab on its top edge. */
function YearlyCard({ f, on, onPress, change }: { f: Facts; on: boolean; onPress: () => void; change?: boolean }) {
  return (
    <View>
      {on ? (
        <View style={styles.tabWrap}>
          <View style={styles.tab}>
            <Text style={styles.tabText}>{`Only ${f.annualPerMonth} a month`}</Text>
          </View>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        onPress={onPress}
        style={[styles.planCard, on && styles.planCardOn, styles.planRow]}
      >
        <View style={styles.flex1}>
          <Text style={styles.planName}>{`${f.trialDays}-day free trial`}</Text>
          <Text style={styles.planPriceLine}>{`Then ${f.annual} per year`}</Text>
        </View>
        {change ? <ChangePill /> : on ? <SymbolView name={sym('checkmark')} size={20} tintColor={Nocturne.text} /> : <Check on={false} />}
      </Pressable>
    </View>
  );
}

function MonthlyCard({ f, on, onPress, change }: { f: Facts; on: boolean; onPress: () => void; change?: boolean }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[styles.planCard, on && styles.planCardOn, styles.planRow, cp.monthlyCard]}
    >
      <View style={styles.flex1}>
        <Text style={styles.planName}>Monthly</Text>
        <Text style={styles.planPriceLine}>{`${f.monthly} per month`}</Text>
      </View>
      {change ? <ChangePill /> : on ? <SymbolView name={sym('checkmark')} size={20} tintColor={Nocturne.text} /> : <Check on={false} />}
    </Pressable>
  );
}

function MonthlyRow({ f, on, onPress }: { f: Facts; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress} style={cp.row}>
      <Check on={on} />
      <Text style={cp.rowText}>Monthly, no free trial</Text>
      <Text style={cp.rowPrice}>{`${f.monthly}/mo`}</Text>
    </Pressable>
  );
}

function ChangePill() {
  return (
    <View style={cp.pill}>
      <Text style={cp.pillText}>Change</Text>
    </View>
  );
}

const cp = StyleSheet.create({
  gapM: { height: Space.l },
  grow: { flexGrow: 1 },
  gapS: { height: Space.s },
  faded: { opacity: 0.35 },
  monthlyCard: { paddingVertical: Space.m },
  linkHit: { alignSelf: 'center', paddingVertical: Space.s, paddingHorizontal: Space.l, marginTop: Space.xs },
  link: { color: Nocturne.text, opacity: 0.85, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.m, alignSelf: 'stretch', marginTop: Space.m, paddingHorizontal: Space.l, paddingVertical: Space.s },
  rowText: { flex: 1, color: Nocturne.text, opacity: 0.85, fontSize: 15, fontWeight: '600' },
  rowPrice: { color: Nocturne.text, opacity: 0.85, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pill: { borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', paddingHorizontal: Space.m, paddingVertical: 6 },
  pillText: { color: Nocturne.text, fontSize: 13, fontWeight: '700' },
});
