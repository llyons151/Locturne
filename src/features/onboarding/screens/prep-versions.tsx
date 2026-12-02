'use no memo';
// Rendered from onboarding-flow, like paywall.tsx: kept out of the React Compiler with it.

/*
 * Ten candidate "prep" screens for the last page before the plans (2026-12-01). Second round: each one copies a
 * real app's screen from Mobbin (user: the first round "feels homemade"; saved rule: copy proven layouts), in
 * Locturne's clothes: the flow's sky, Nocturne colours, the white button, smoked cards, SF Symbols.
 * Review only: `?prep=N` shows version N in place of `offer` (tools/paywall-versions-lab).
 * Every number is theirs (estimate.ts). Where the reference had an invented average, a review, an award or a
 * research claim, it's left out or replaced with their own answer.
 */

import { SymbolView } from 'expo-symbols';
import { useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { PrimaryButton } from '@/components/buttons';
import { Reveal, WordsIn } from '@/components/motion';
import { Text } from '@/components/text';
import { track } from '@/lib/analytics';
import * as haptic from '@/lib/haptics';
import { Gap, Nocturne, Space } from '@/theme';

import { methodCopy } from '../content';
import { dateFromToday, formatClock, formatWhen, weeklyAmount } from '../estimate';
import type { StepContext, StepView } from '../steps';
import { AMOUNT_BLUE, page } from '../ui';

export const PREP_VERSIONS: { name: string; idea: string }[] = [
  { name: 'After QUITTR (analysis)', idea: 'QUITTR’s “Analysis complete” bars, with their own minutes in bed vs. their plan instead of an average.' },
  { name: 'After QUITTR (symptoms)', idea: 'QUITTR’s sectioned symptom checklist: Nights, Mornings, Days, tap all that fit.' },
  { name: 'After QUITTR (plan card)', idea: 'QUITTR’s “we’ve built a plan just for you” membership card: locked nights 0, bedtime, start date.' },
  { name: 'After QUITTR (benefits)', idea: 'QUITTR’s last page before the price: one headline, four benefit rows with round icon badges.' },
  { name: 'After Insight Timer', idea: 'Insight Timer’s “By <date>” rising chart, here the real hours back week by week, with how it’s worked out.' },
  { name: 'After Cal AI', idea: 'Cal AI’s “Goal:” plan summary: one big tile, three small ones, “You can edit this anytime”, then your info.' },
  { name: 'After Breathwrk', idea: 'Breathwrk’s “Your custom plan is ready”: an arc behind stacked outcome pills, then when it starts.' },
  { name: 'After Speak / Alan', idea: 'Speak’s and Alan’s streak goal: pick 3, 7, 14 or 30 locked nights, “I’m committed”.' },
  { name: 'After Runna', idea: 'Runna’s plan hero: a dark card with a badge, then “Welcome to your 21-night plan”.' },
  { name: 'After Garmin', idea: 'Garmin’s “Review your personalized targets” list: every setting in one grouped list, with Edit.' },
];

const PLAN_NIGHTS = 21;

type Facts = {
  bed: string;
  wake: string;
  feetDown: string;
  methodShort: string;
  until: string;
  weekly: string;
  weeklyMinutes: number;
  yearlyHours: number;
  nightMin: number;
  morningMin: number;
  nights: number;
  today: string;
  planDate: string;
  hasNumber: boolean;
  go: () => void;
  edit: StepContext['edit'];
};

function factsOf(ctx: StepContext): Facts {
  const { answers, numbers } = ctx;
  const method = methodCopy(answers.method ?? 'steps', { wake: answers.wake });
  return {
    bed: formatWhen(answers.bedtime),
    wake: formatClock(answers.wake),
    feetDown: formatClock(numbers.feetDown),
    methodShort: method.short,
    until: method.until,
    weekly: weeklyAmount(numbers.weeklyMinutes),
    weeklyMinutes: numbers.weeklyMinutes,
    yearlyHours: numbers.yearlyHours,
    nightMin: answers.nightMinutes ?? 0,
    morningMin: answers.morningMinutes ?? 0,
    nights: answers.nightsPerWeek ?? 7,
    today: dateFromToday(0),
    planDate: dateFromToday(PLAN_NIGHTS),
    hasNumber: !numbers.skipped && !numbers.lightUser,
    go: ctx.entitled ? ctx.finishSetup : ctx.next,
    edit: ctx.edit,
  };
}

/** The version `offer` shows (user picked 2026-12-01). */
export const LIVE_PREP = 8;

export function prepVersion(ctx: StepContext, n: number): StepView {
  const build = [analysis, symptoms, planCard, benefits, byDate, calGoal, customReady, streakGoal, planHero, reviewList][
    n >= 1 && n <= 10 ? n - 1 : 0
  ];
  return build(factsOf(ctx));
}

/* ---------- Shared ---------- */

/** Picks shared by a page's body and its footer (a StepView is two trees). */
const store = new Map<string, unknown>();
const listeners = new Set<() => void>();
function useLocal<T>(key: string, initial: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => (store.has(key) ? (store.get(key) as T) : initial),
  );
  return [
    value,
    (next: T) => {
      store.set(key, next);
      listeners.forEach((l) => l());
    },
  ];
}

/** SF Symbol → Material name, for Android and the web preview. */
const MATERIAL: Record<string, string> = {
  'checkmark.circle.fill': 'check_circle',
  'checkmark.seal.fill': 'verified',
  circle: 'radio_button_unchecked',
  'moon.zzz.fill': 'bedtime',
  'moon.fill': 'dark_mode',
  'moon.stars.fill': 'bedtime',
  'sunrise.fill': 'wb_twilight',
  'sun.max.fill': 'wb_sunny',
  'bed.double.fill': 'bed',
  'alarm.fill': 'alarm',
  calendar: 'calendar_month',
  hourglass: 'hourglass_empty',
  'figure.walk': 'directions_walk',
  'brain.head.profile': 'psychology',
  'heart.fill': 'favorite',
  'bolt.fill': 'bolt',
  'flag.checkered': 'flag',
  pencil: 'edit',
  'chevron.right': 'chevron_right',
  'info.circle': 'info',
  'lock.fill': 'lock',
};
const symbol = (ios: string) => ({ ios, android: MATERIAL[ios] ?? 'circle', web: MATERIAL[ios] ?? 'circle' }) as never;

function Icon({ name, size = 20, color = Nocturne.text }: { name: string; size?: number; color?: string }) {
  return <SymbolView name={symbol(name)} size={size} tintColor={color} />;
}

const button = (label: string, onPress: () => void, disabled?: boolean) => (
  <PrimaryButton label={label} onPress={onPress} disabled={disabled} />
);

/** A bold run inside a line, as QUITTR's rows have. */
function Rich({ parts, style }: { parts: (string | [string])[]; style: object }) {
  return (
    <Text style={style}>
      {parts.map((p, i) => (typeof p === 'string' ? p : <Text key={i} style={styles.bold}>{p[0]}</Text>))}
    </Text>
  );
}

/* ---------- 1. After QUITTR: "Analysis complete" ---------- */

function analysis(f: Facts): StepView {
  const daily = f.nightMin + f.morningMin;
  const max = Math.max(daily, 1);
  return {
    body: (
      <View style={[page.top, styles.center]}>
        <View style={styles.titleRow}>
          <Text style={styles.qTitle}>Analysis complete</Text>
          <Icon name="checkmark.circle.fill" size={22} color={AMOUNT_BLUE} />
        </View>
        <Text style={styles.qSub}>We’ve got some news to break to you…</Text>
        <Text style={styles.qLead}>{daily ? 'Your answers add up to a lot of time on your phone in bed.' : 'Your answers say the phone still finds its way into bed.'}</Text>
        <View style={styles.bars}>
          <Bar value={daily} max={max} label="Today" caption={`${daily} min`} strong />
          <Bar value={0} max={max} label="Your plan" caption="0 min" />
        </View>
        <Text style={styles.qResult}>
          <Text style={{ color: AMOUNT_BLUE, fontWeight: '700' }}>{`${daily} minutes`}</Text>
          {' a day in bed on your apps'}
        </Text>
        <Text style={styles.qFoot}>* From your answers: {f.nightMin} min after bedtime, {f.morningMin} min after the alarm.</Text>
      </View>
    ),
    footer: button('Check your symptoms', f.go),
  };
}

function Bar({ value, max, label, caption, strong }: { value: number; max: number; label: string; caption: string; strong?: boolean }) {
  const height = 210 * (value / max);
  return (
    <View style={styles.barCol}>
      <View style={styles.barTrack}>
        <View style={[styles.bar, { height: Math.max(height, 10) }, strong ? styles.barStrong : styles.barPlan]}>
          <Text style={[styles.barCaption, !strong && styles.barCaptionPlan]}>{caption}</Text>
        </View>
      </View>
      <Text style={styles.barLabel}>{label}</Text>
    </View>
  );
}

/* ---------- 2. After QUITTR: the symptom checklist ---------- */

const SYMPTOMS: { section: string; rows: { key: string; parts: (string | [string])[] }[] }[] = [
  {
    section: 'Nights',
    rows: [
      { key: 'late', parts: ['Scrolling ', ['long after'], ' you meant to stop'] },
      { key: 'asleep', parts: [['Can’t fall asleep'], ' after the phone'] },
      { key: 'onemore', parts: ['“', ['One more'], '” video, again and again'] },
    ],
  },
  {
    section: 'Mornings',
    rows: [
      { key: 'snooze', parts: [['Snoozing'], ' and scrolling in bed'] },
      { key: 'first', parts: ['Phone is the ', ['first thing'], ' you touch'] },
      { key: 'rush', parts: [['Rushing'], ' or late to things'] },
    ],
  },
  {
    section: 'Days',
    rows: [
      { key: 'tired', parts: [['Tired'], ' or ', ['foggy'], ' all day'] },
      { key: 'guilt', parts: [['Guilt'], ' about the hours gone'] },
      { key: 'notime', parts: ['No time for the things ', ['you care about']] },
    ],
  },
];

function SymptomsBody() {
  const [picked, setPicked] = useLocal<string[]>('prep2', []);
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <Text style={styles.navTitle}>Symptoms</Text>
      <Text style={styles.navSub}>Pick any you’ve felt this month.</Text>
      {SYMPTOMS.map((s) => (
        <View key={s.section}>
          <Text style={styles.listSection}>{s.section}</Text>
          {s.rows.map((r) => {
            const on = picked.includes(r.key);
            return (
              <Pressable
                key={r.key}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  haptic.tap();
                  setPicked(on ? picked.filter((k) => k !== r.key) : [...picked, r.key]);
                }}
                style={[styles.check, on && styles.checkOn]}
              >
                <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? AMOUNT_BLUE : Nocturne.text2} />
                <Rich parts={r.parts} style={styles.checkText} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

function symptoms(f: Facts): StepView {
  return { body: <SymptomsBody />, footer: button('Fix my nights', f.go) };
}

/* ---------- 3. After QUITTR: the plan card ---------- */

function planCard(f: Facts): StepView {
  return {
    body: (
      <View style={[page.top, styles.center]}>
        <Text style={styles.bigCenterTitle}>Based on your answers, we’ve built a plan just for you.</Text>
        <View style={styles.memberWrap}>
          <View style={styles.member}>
            <View style={styles.memberField}>
              <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
                <Defs>
                  <LinearGradient id="field" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#3B4FA8" />
                    <Stop offset="0.6" stopColor="#5B78D6" />
                    <Stop offset="1" stopColor="#A3BDF5" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100" height="100" fill="url(#field)" />
              </Svg>
              <View style={styles.memberTop}>
                <Text style={styles.memberBrand}>LOCTURNE</Text>
                <Icon name="moon.fill" size={20} />
              </View>
              <View>
                <Text style={styles.memberLabel}>Locked nights</Text>
                <Text style={styles.memberValue}>0 nights</Text>
              </View>
            </View>
            <View style={styles.memberStrip}>
              <View>
                <Text style={styles.memberStripLabel}>Bedtime</Text>
                <Text style={styles.memberStripValue}>{f.bed}</Text>
              </View>
              <View style={styles.right}>
                <Text style={styles.memberStripLabel}>Starts</Text>
                <Text style={styles.memberStripValue}>{f.today}</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
    ),
    footer: button('Continue', f.go),
  };
}

/* ---------- 4. After QUITTR: the benefits page ---------- */

const BADGES = ['#5B78D6', '#8A6FD1', '#3E9C8F', '#D9A441'];

function benefits(f: Facts): StepView {
  const rows: { icon: string; parts: (string | [string])[] }[] = [
    { icon: 'moon.zzz.fill', parts: ['Apps ', ['asleep at ' + f.bed], ' on your nights'] },
    { icon: 'sun.max.fill', parts: ['Up ', ['on time'], ', not scrolling in bed'] },
    { icon: 'brain.head.profile', parts: ['Mornings that start with ', ['you'], ', not a feed'] },
    { icon: 'hourglass', parts: f.hasNumber ? ['About ', [f.weekly + ' a week'], ' back'] : ['Your ', ['evenings'], ' back'] },
  ];
  return {
    body: (
      <View style={[page.top, styles.center]}>
        <View style={styles.badgeHero}>
          <Icon name="moon.zzz.fill" size={56} color={Nocturne.text} />
        </View>
        <Text style={styles.bigCenterTitle}>Take back your nights</Text>
        <View style={styles.benefitList}>
          {rows.map((r, i) => (
            <Reveal rise key={i}>
              <View style={styles.benefit}>
                <View style={[styles.badge, { backgroundColor: BADGES[i] }]}>
                  <Icon name={r.icon} size={13} color="#fff" />
                </View>
                <Rich parts={r.parts} style={styles.benefitText} />
              </View>
            </Reveal>
          ))}
        </View>
      </View>
    ),
    footer: button('Become a Locturne', f.go),
    secondary: <Text style={styles.trust}>Your apps, your hours. Change it anytime.</Text>,
  };
}

/* ---------- 5. After Insight Timer: "By <date>" chart ---------- */

function byDate(f: Facts): StepView {
  const perWeek = f.weeklyMinutes / 60;
  const W = 280;
  const H = 170;
  // Week 0..3: hours back so far. Straight steps up; drawn as a smooth line through them.
  const pts = [0, 1, 2, 3].map((w) => ({ x: (w / 3) * W, y: H - (w / 3) * (H - 12) }));
  const d = `M ${pts[0].x} ${pts[0].y} C ${W * 0.2} ${H - 10}, ${W * 0.3} ${H * 0.55}, ${pts[2].x} ${pts[2].y} S ${W * 0.9} ${pts[3].y + 2}, ${pts[3].x} ${pts[3].y}`;
  return {
    body: (
      <View style={[page.top, styles.center]}>
        <Text style={styles.byDate}>{`By ${f.planDate}`}</Text>
        <Text style={styles.bySub}>{f.hasNumber ? `you’ll have about ${Math.round(perWeek * 3)} hours back, and nights that end on time.` : 'nights that end on time will just be how it goes.'}</Text>
        <View style={styles.chart}>
          <Svg width={W} height={H}>
            {[0, 1, 2, 3].map((w) => (
              <Path key={w} d={`M ${(w / 3) * W} 0 V ${H}`} stroke="rgba(255,255,255,0.10)" strokeWidth={1} />
            ))}
            <Path d={`M 0 ${H} H ${W}`} stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
            <Path d={d} stroke={AMOUNT_BLUE} strokeWidth={5} strokeLinecap="round" fill="none" />
            <Circle cx={pts[3].x - 3} cy={pts[3].y + 3} r={6} fill={Nocturne.text} />
          </Svg>
          <View style={styles.axis}>
            <Text style={styles.axisText}>Tonight</Text>
            <Text style={styles.axisText}>Week 3</Text>
          </View>
        </View>
        <View style={styles.infoCard}>
          <Icon name="info.circle" size={20} color={Nocturne.text2} />
          <Text style={styles.infoText}>
            {f.hasNumber
              ? `From your answers: ${f.nightMin} min after bedtime and ${f.morningMin} min after the alarm, ${f.nights} nights a week. That’s ${f.weekly} a week.`
              : `From your answers: apps asleep at ${f.bed}, awake once ${f.until}.`}
          </Text>
        </View>
      </View>
    ),
    footer: button('Let’s do this', f.go),
  };
}

/* ---------- 6. After Cal AI: "Goal:" summary ---------- */

function calGoal(f: Facts): StepView {
  return {
    body: (
      <View style={page.top}>
        <View style={styles.center}>
          <View style={styles.checkBadge}>
            <Icon name="checkmark.circle.fill" size={30} />
          </View>
          <Text style={styles.bigCenterTitle}>Goal: phone down by {f.bed}</Text>
        </View>
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Your nightly plan</Text>
          <Text style={styles.panelSub}>You can edit this anytime</Text>
          <View style={styles.tileBig}>
            <View style={styles.tileIcon}>
              <Icon name="moon.zzz.fill" size={22} />
            </View>
            <View>
              <Text style={styles.tileBigValue}>{f.bed}</Text>
              <Text style={styles.tileLabel}>Apps go to sleep</Text>
            </View>
          </View>
          <View style={styles.tileRow}>
            <Tile icon="sunrise.fill" value={f.wake} label="Alarm" />
            <Tile icon="figure.walk" value={f.methodShort} label="To wake them" />
            <Tile icon="calendar" value={`${f.nights}/wk`} label="Nights" />
          </View>
        </View>
        <View style={[styles.panel, styles.panelGap]}>
          <Text style={styles.panelTitle}>Your info</Text>
          <Text style={styles.panelSub}>Based on your inputs.</Text>
          <Text style={styles.infoLine}>{`Scrolling after bedtime: ${f.nightMin} min`}</Text>
          <Text style={styles.infoLine}>{`In bed after the alarm: ${f.morningMin} min`}</Text>
        </View>
      </View>
    ),
    footer: button('Let’s get started!', f.go),
  };
}

function Tile({ icon, value, label }: { icon: string; value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Icon name={icon} size={16} color={Nocturne.text2} />
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

/* ---------- 7. After Breathwrk: "Your custom plan is ready" ---------- */

function customReady(f: Facts): StepView {
  const pills = ['Fall asleep sooner', 'Stop scrolling in bed', 'Get up on time', 'Own your mornings'];
  return {
    body: (
      <View style={[page.top, styles.center]}>
        <Text style={styles.brandSmall}>locturne</Text>
        <Text style={styles.readyTitle}>Your custom plan is ready</Text>
        <View style={styles.arcBox}>
          <Svg style={StyleSheet.absoluteFill} viewBox="0 0 400 300" preserveAspectRatio="none">
            <Path d="M -20 300 Q 200 -150 420 300" stroke="rgba(255,255,255,0.55)" strokeWidth={2} fill="none" />
          </Svg>
          {pills.map((p, i) => (
            <Reveal rise key={p} delay={200 + i * 120}>
              <View style={styles.pill}>
                <Text style={styles.pillText}>{p}</Text>
              </View>
            </Reveal>
          ))}
        </View>
        <Text style={styles.readyWhen}>{`Starting tonight at ${f.bed}`}</Text>
      </View>
    ),
    footer: button('Let’s go', f.go),
  };
}

/* ---------- 8. After Speak / Alan: the streak goal ---------- */

const GOALS = [
  { n: 3, label: 'Baby steps' },
  { n: 7, label: 'Strong start' },
  { n: 14, label: 'Committed' },
  { n: 30, label: 'Unstoppable' },
];

function StreakBody() {
  const [goal, setGoal] = useLocal<number>('prep8', 7);
  return (
    <View style={[page.top, styles.center]}>
      {/* A large native SF Symbol on the sky, no ring round it (user 2026-12-01: the ringed moon and the baked
          moon icon both looked cheap; "HD premium", "super native"). Moon white, stars in the reveal's blue. */}
      <Reveal rise>
        <View style={styles.goalMoon}>
          <SymbolView
            name={symbol('moon.stars.fill')}
            size={88}
            type="palette"
            colors={[Nocturne.text, AMOUNT_BLUE]}
            weight="regular"
          />
        </View>
      </Reveal>
      <WordsIn text="Set your first goal, make a commitment" style={styles.bigCenterTitle} header />
      {/* The options sit centred between the headline and the button (user 2026-12-01). The body ends ~22pt above
          the button, so the top side gets that much more to even the two gaps out. */}
      <View style={styles.goalLead} />
      <View style={styles.fill} />
      <View style={styles.goalList}>
        {GOALS.map((g) => {
          const on = goal === g.n;
          return (
            <Reveal rise key={g.n}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  haptic.tap();
                  setGoal(g.n);
                }}
                style={[styles.goal, on && styles.goalOn]}
              >
                <Text style={styles.goalN}>{`${g.n} locked nights`}</Text>
                <Text style={styles.goalLabel}>{g.label}</Text>
                {on ? (
                  <View style={styles.goalTick}>
                    <Icon name="checkmark.circle.fill" size={24} />
                  </View>
                ) : null}
              </Pressable>
            </Reveal>
          );
        })}
      </View>
      <View style={styles.fill} />
    </View>
  );
}

function streakGoal(f: Facts): StepView {
  // The pick isn't kept anywhere yet; it's recorded so the goals people choose can be seen (2026-12-01).
  const go = () => {
    track('first_goal', { nights: (store.get('prep8') as number | undefined) ?? 7 });
    f.go();
  };
  return { body: <StreakBody />, footer: button('I’m committed', go) };
}

/* ---------- 9. After Runna: the plan hero ---------- */

function planHero(f: Facts): StepView {
  return {
    body: (
      <View style={page.top}>
        <Reveal rise>
          <View style={styles.hero}>
            <View style={styles.heroBadge}>
              <Svg width={120} height={140} viewBox="0 0 120 140">
                <Path d="M60 4 L114 22 V70 C114 104 90 126 60 136 C30 126 6 104 6 70 V22 Z" fill="#0B1020" stroke="#A3BDF5" strokeWidth={4} />
              </Svg>
              <View style={styles.heroBadgeInner}>
                <Text style={styles.heroBadgeNum}>{PLAN_NIGHTS}</Text>
                <Icon name="moon.fill" size={18} color={AMOUNT_BLUE} />
              </View>
            </View>
            <View>
              <Text style={styles.heroName}>{`${PLAN_NIGHTS}-night plan`}</Text>
              <Text style={styles.heroMeta}>{`${PLAN_NIGHTS} nights · ${f.bed}`}</Text>
              <Text style={styles.heroLine}>{`Apps asleep every night you picked, back once ${f.until}.`}</Text>
            </View>
          </View>
        </Reveal>
        <Text style={styles.heroTitle}>{`Welcome to your ${PLAN_NIGHTS}-night plan`}</Text>
        <Text style={styles.heroSub}>{`Your plan has been built from your answers. It finishes ${f.planDate}.`}</Text>
      </View>
    ),
    footer: button('Continue', f.go),
  };
}

/* ---------- 10. After Garmin: "Review your personalized targets" ---------- */

function reviewList(f: Facts): StepView {
  const rows: { label: string; value: string; edit?: 'bedtime' | 'wake' | 'method' }[] = [
    { label: 'Bedtime', value: `Apps asleep at ${f.bed}`, edit: 'bedtime' },
    { label: 'Alarm', value: f.wake, edit: 'wake' },
    { label: 'To wake your apps', value: f.methodShort, edit: 'method' },
    { label: 'Nights a week', value: `${f.nights} nights` },
    { label: 'Target date', value: f.planDate },
  ];
  return {
    body: (
      <View style={page.top}>
        <Text style={styles.reviewTitle}>Review your personalized plan</Text>
        <Text style={styles.reviewSub}>We’ve set these from your onboarding answers.</Text>
        <View style={styles.group}>
          {f.hasNumber ? (
            <View style={styles.groupHero}>
              <Text style={styles.groupHeroLabel}>Time back a week</Text>
              <Text style={styles.groupHeroValue}>{f.weekly}</Text>
            </View>
          ) : null}
          {rows.map((r) => (
            <Pressable
              key={r.label}
              disabled={!r.edit}
              onPress={r.edit ? () => f.edit(r.edit!) : undefined}
              style={[styles.groupRow, r === rows[rows.length - 1] && styles.groupLast]}
              accessibilityRole={r.edit ? 'button' : undefined}
            >
              <View style={styles.fill}>
                <Text style={styles.groupLabel}>{r.label}</Text>
                <Text style={styles.groupValue}>{r.value}</Text>
              </View>
              {r.edit ? <Icon name="chevron.right" size={14} color={Nocturne.text2} /> : null}
            </Pressable>
          ))}
        </View>
      </View>
    ),
    footer: button('Next', f.go),
  };
}

/* ---------- Styles ---------- */

const CARD_FILL = 'rgba(255,255,255,0.05)';
const CARD_EDGE = 'rgba(255,255,255,0.08)';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center' },
  right: { alignItems: 'flex-end' },
  bold: { fontWeight: '700', color: Nocturne.text },
  scroll: { paddingTop: Gap.pageTop, paddingBottom: Space.xxl },

  // 1
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.s },
  qTitle: { color: Nocturne.text, fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4 },
  qSub: { color: Nocturne.text, opacity: 0.86, fontSize: 17, lineHeight: 23, marginTop: Space.xs, textAlign: 'center' },
  qLead: { color: Nocturne.text, fontSize: 17, lineHeight: 23, fontWeight: '600', textAlign: 'center', marginTop: Space.l, paddingHorizontal: Space.m },
  bars: { flexDirection: 'row', gap: Space.xl, marginTop: Space.xl, alignItems: 'flex-end' },
  barCol: { alignItems: 'center', width: 88 },
  barTrack: { height: 220, justifyContent: 'flex-end', width: 88, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.25)' },
  bar: { width: 88, borderTopLeftRadius: 8, borderTopRightRadius: 8, alignItems: 'center', paddingTop: Space.s },
  barStrong: { backgroundColor: '#C9545A' },
  barPlan: { backgroundColor: '#4E9E7E' },
  barCaption: { color: '#fff', fontSize: 17, fontWeight: '700' },
  barCaptionPlan: { position: 'absolute', top: -26, color: Nocturne.text },
  barLabel: { color: Nocturne.text2, fontSize: 13, fontWeight: '600', marginTop: Space.s },
  qResult: { color: Nocturne.text, fontSize: 16, marginTop: Space.l, textAlign: 'center' },
  qFoot: { color: Nocturne.text2, fontSize: 12, lineHeight: 16, marginTop: Space.m, textAlign: 'center', paddingHorizontal: Space.l },

  // 2
  navTitle: { color: Nocturne.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  navSub: { color: Nocturne.text2, fontSize: 15, textAlign: 'center', marginTop: Space.xs },
  listSection: { color: Nocturne.text, fontSize: 15, fontWeight: '600', marginTop: Space.xl, marginBottom: Space.s },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.m,
    minHeight: 60,
    paddingHorizontal: Space.l,
    paddingVertical: Space.m,
    marginBottom: Space.s,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  checkOn: { backgroundColor: 'rgba(163,189,245,0.20)', borderColor: 'rgba(163,189,245,0.55)' },
  checkText: { flex: 1, color: Nocturne.text, opacity: 0.92, fontSize: 16, lineHeight: 21 },

  // 3, 4, 6, 8 shared title
  bigCenterTitle: { color: Nocturne.text, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center', paddingHorizontal: Space.s },
  memberWrap: { width: '100%', marginTop: Space.xxl, paddingHorizontal: Space.l },
  member: { width: '100%', borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#1A1C24', borderWidth: 1, borderColor: CARD_EDGE },
  memberField: { height: 240, padding: Space.l, justifyContent: 'space-between', overflow: 'hidden' },
  memberTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  memberBrand: { color: '#fff', fontSize: 14, fontWeight: '800', letterSpacing: 2 },
  memberLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600' },
  memberValue: { color: '#fff', fontSize: 30, lineHeight: 36, fontWeight: '600' },
  memberStrip: { flexDirection: 'row', justifyContent: 'space-between', padding: Space.l, backgroundColor: '#161925' },
  memberStripLabel: { color: Nocturne.text2, fontSize: 13 },
  memberStripValue: { color: Nocturne.text, fontSize: 17, fontWeight: '600', marginTop: 2 },

  // 4
  badgeHero: { width: 104, height: 104, borderRadius: 52, backgroundColor: CARD_FILL, borderWidth: 1, borderColor: CARD_EDGE, alignItems: 'center', justifyContent: 'center', marginBottom: Space.xl },
  benefitList: { alignSelf: 'stretch', marginTop: Space.xl, gap: Space.l, paddingHorizontal: Space.s },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: Space.m },
  badge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  benefitText: { flex: 1, color: Nocturne.text, opacity: 0.92, fontSize: 17, lineHeight: 23 },
  trust: { color: Nocturne.text2, fontSize: 13, fontWeight: '600', textAlign: 'center' },

  // 5
  byDate: { color: Nocturne.text, fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -0.6, textAlign: 'center' },
  bySub: { color: Nocturne.text, opacity: 0.9, fontSize: 18, lineHeight: 25, textAlign: 'center', marginTop: Space.s, paddingHorizontal: Space.m },
  chart: { marginTop: Space.xl, alignItems: 'center' },
  axis: { width: 280, flexDirection: 'row', justifyContent: 'space-between', marginTop: Space.xs },
  axisText: { color: Nocturne.text2, fontSize: 12 },
  infoCard: { alignSelf: 'stretch', marginTop: Space.xl, flexDirection: 'row', gap: Space.m, padding: Space.l, borderRadius: 18, backgroundColor: CARD_FILL, borderWidth: 1, borderColor: CARD_EDGE },
  infoText: { flex: 1, color: Nocturne.text, opacity: 0.88, fontSize: 14, lineHeight: 20 },

  // 6
  checkBadge: { marginBottom: Space.m },
  panel: { marginTop: Space.xl, padding: Space.l, borderRadius: 24, borderCurve: 'continuous', backgroundColor: CARD_FILL, borderWidth: 1, borderColor: CARD_EDGE },
  panelGap: { marginTop: Space.m },
  panelTitle: { color: Nocturne.text, fontSize: 18, fontWeight: '700' },
  panelSub: { color: Nocturne.text2, fontSize: 13, marginTop: 2, marginBottom: Space.m },
  tileBig: { flexDirection: 'row', alignItems: 'center', gap: Space.l, padding: Space.l, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)' },
  tileIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  tileBigValue: { color: Nocturne.text, fontSize: 32, lineHeight: 38, fontWeight: '700' },
  tileRow: { flexDirection: 'row', gap: Space.s, marginTop: Space.s },
  tile: { flex: 1, padding: Space.m, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)', gap: 2 },
  tileValue: { color: Nocturne.text, fontSize: 16, fontWeight: '700', marginTop: Space.xs },
  tileLabel: { color: Nocturne.text2, fontSize: 12 },
  infoLine: { color: Nocturne.text, opacity: 0.9, fontSize: 15, lineHeight: 22 },

  // 7
  brandSmall: { color: Nocturne.text, fontSize: 15, fontWeight: '600', letterSpacing: 2 },
  readyTitle: { color: Nocturne.text, fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -0.8, textAlign: 'center', marginTop: Space.m },
  arcBox: { alignSelf: 'stretch', height: 300, marginTop: Space.xl, alignItems: 'center', justifyContent: 'center', gap: Space.m },
  pill: { paddingHorizontal: Space.l, paddingVertical: Space.m, borderRadius: 999, backgroundColor: '#262B3A', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  pillText: { color: Nocturne.text, fontSize: 16, fontWeight: '500' },
  readyWhen: { color: Nocturne.text, fontSize: 22, lineHeight: 28, fontWeight: '600', textAlign: 'center', marginTop: Space.l },

  // 8
  goalMoon: { width: 104, height: 104, alignItems: 'center', justifyContent: 'center', marginBottom: Space.l },
  goalLead: { height: 22 },
  goalList: { alignSelf: 'stretch', gap: Space.m },
  goal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 60,
    paddingHorizontal: Space.l,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: CARD_FILL,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  goalOn: { borderColor: Nocturne.text, backgroundColor: 'rgba(255,255,255,0.09)' },
  goalN: { color: Nocturne.text, fontSize: 17, fontWeight: '600' },
  goalLabel: { color: Nocturne.text2, fontSize: 15 },
  goalTick: { position: 'absolute', top: -12, right: -10, backgroundColor: '#0B1020', borderRadius: 14 },

  // 9
  hero: { height: 350, borderRadius: 26, borderCurve: 'continuous', backgroundColor: '#0E1426', borderWidth: 1, borderColor: CARD_EDGE, padding: Space.l, justifyContent: 'space-between' },
  heroBadge: { alignSelf: 'center', marginTop: Space.l, width: 120, height: 140, alignItems: 'center', justifyContent: 'center' },
  heroBadgeInner: { position: 'absolute', alignItems: 'center' },
  heroBadgeNum: { color: Nocturne.text, fontSize: 44, lineHeight: 48, fontWeight: '800' },
  heroName: { color: Nocturne.text, fontSize: 20, fontWeight: '700' },
  heroMeta: { color: Nocturne.text, opacity: 0.86, fontSize: 15, marginTop: 2 },
  heroLine: { color: Nocturne.text, opacity: 0.86, fontSize: 14, lineHeight: 19, marginTop: Space.s },
  heroTitle: { color: Nocturne.text, fontSize: 26, lineHeight: 32, fontWeight: '700', textAlign: 'center', marginTop: Space.xl },
  heroSub: { color: Nocturne.text, opacity: 0.86, fontSize: 16, lineHeight: 22, textAlign: 'center', marginTop: Space.s, paddingHorizontal: Space.m },

  // 10
  reviewTitle: { color: Nocturne.text, fontSize: 22, lineHeight: 28, fontWeight: '600', textAlign: 'center' },
  reviewSub: { color: Nocturne.text2, fontSize: 14, lineHeight: 19, textAlign: 'center', marginTop: Space.s, paddingHorizontal: Space.l },
  group: { marginTop: Space.xl, borderRadius: 18, overflow: 'hidden', backgroundColor: CARD_FILL, borderWidth: 1, borderColor: CARD_EDGE },
  groupHero: { padding: Space.l, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Nocturne.edge },
  groupHeroLabel: { color: Nocturne.text, fontSize: 16 },
  groupHeroValue: { color: AMOUNT_BLUE, fontSize: 22, fontWeight: '600', marginTop: 2 },
  groupRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.l, paddingVertical: Space.m, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Nocturne.edge },
  groupLast: { borderBottomWidth: 0 },
  groupLabel: { color: Nocturne.text, fontSize: 16 },
  groupValue: { color: Nocturne.text2, fontSize: 14, marginTop: 2 },
  groupHeader: { paddingHorizontal: Space.l, paddingVertical: Space.s, backgroundColor: 'rgba(255,255,255,0.05)' },
  groupHeaderText: { color: Nocturne.text2, fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
});
