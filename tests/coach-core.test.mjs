import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLog, weaknessScores, allocateMinutes, buildPlan, planToICS, trendOf, coachSummary } from '../coach-core.js';

const LOG = `
2026-12-28 vs Falcons | comms | L | mistakes 6 | late callouts
2026-12-30 AimLab ranked | aim | W | mistakes 2
01/02/2027 vs Nova | rotation | L | mistakes 4
2027-01-02 训练赛 沟通 | 负 | 失误 3
a line with no date or tag
2027-13-40 vs Ghost | aim | L | mistakes 9
`;

test('parses dated, tagged lines and flags the rest instead of dropping them', () => {
  const { entries, flagged } = parseLog(LOG);
  assert.equal(entries.length, 4);
  assert.equal(flagged.length, 2); // undated line + impossible date
  const cn = entries.find((e) => e.raw.includes('训练赛'));
  assert.equal(cn.tag, 'comms');
  assert.equal(cn.result, 'L');
  assert.equal(cn.mistakes, 3);
});

test('losses and recent mistakes rank a weakness higher', () => {
  const { entries } = parseLog(LOG);
  const scores = weaknessScores(entries);
  assert.equal(scores[0].tag, 'comms'); // 6+3 mistakes, both losses
  assert.ok(scores.find((s) => s.tag === 'comms').score >
            scores.find((s) => s.tag === 'aim').score);
});

test('allocation sums to the practice budget in 5-minute blocks', () => {
  const { entries } = parseLog(LOG);
  const alloc = allocateMinutes(weaknessScores(entries), 420);
  assert.equal(alloc.reduce((s, a) => s + a.minutes, 0), 420);
  assert.ok(alloc.every((a) => a.minutes % 5 === 0 && a.minutes >= 5));
});

test('plan covers every day within the daily budget and exports ICS', () => {
  const { entries } = parseLog(LOG);
  const { plan } = buildPlan(weaknessScores(entries),
    { days: 7, minutesPerDay: 60, startDate: new Date(2027, 0, 4) });
  assert.equal(plan.length, 7);
  for (const day of plan) {
    assert.ok(day.blocks.reduce((s, b) => s + b.minutes, 0) <= 60);
  }
  const ics = planToICS(plan);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20270104T190000/);
  assert.match(ics, /ScrimLoop drills/);
});

test('multi-tag line splits its mistakes instead of inflating every tag', () => {
  const { entries } = parseLog('2027-01-03 vs Nova | comms + rotation | L | mistakes 8');
  assert.deepEqual(entries[0].tags, ['comms', 'rotation']);
  const scores = weaknessScores(entries);
  assert.equal(scores.length, 2);
  assert.ok(scores.every((x) => x.mistakes === 4 && x.sessions === 1));
});

test('trend compares newer half of sessions against the older half', () => {
  const day = (d, m) => ({ date: new Date(2027, 0, d), mistakes: m });
  assert.equal(trendOf([day(1, 2), day(3, 6)]).trend, 'worsening');
  assert.equal(trendOf([day(1, 6), day(3, 2)]).trend, 'improving');
  assert.equal(trendOf([day(1, 4), day(3, 4)]).trend, 'steady');
  assert.equal(trendOf([day(1, 4)]).trend, 'new');
  const { entries } = parseLog([
    '2027-01-01 a | aim | W | mistakes 2',
    '2027-01-05 b | aim | L | mistakes 8',
  ].join('\n'));
  assert.equal(weaknessScores(entries)[0].trend, 'worsening');
});

test('coach summary reports record, per-tag W-L, and focus pick', () => {
  const { entries } = parseLog(LOG);
  const scores = weaknessScores(entries);
  const summary = coachSummary(entries, scores);
  assert.equal(summary.sessions, 4);
  assert.equal(summary.wins, 1);
  assert.equal(summary.losses, 3);
  assert.equal(summary.winRate, 25);
  assert.equal(summary.focusTag, 'comms');
  const comms = scores.find((s) => s.tag === 'comms');
  assert.equal(comms.wins, 0);
  assert.equal(comms.losses, 2);
  // A worsening weakness outranks a slightly larger improving one.
  const picked = coachSummary([], [
    { tag: 'aim', score: 10, trend: 'improving' },
    { tag: 'comms', score: 9, trend: 'worsening' },
  ]);
  assert.equal(picked.focusTag, 'comms');
  assert.deepEqual(picked.improving, ['aim']);
  assert.equal(picked.winRate, null);
});

test('score line fills in the result; the date is never read as a score', () => {
  const { entries } = parseLog([
    '2027-01-03 vs Falcons | comms | 9-13 | mistakes 6',
    '2027-01-04 vs Nova | aim | 13:9 | mistakes 2',
    '2027-01-05 vs Nova | rotation | 12-12 | mistakes 3',
    '2027-01-06 vs Nova | utility | mistakes 1',
    '2027-01-07 vs Nova | economy | W | 9-13 | mistakes 1',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.result), ['L', 'W', 'D', null, 'W']);
  assert.deepEqual(entries[0].score, { ours: 9, theirs: 13, margin: 4 });
  assert.equal(entries[3].score, null); // 01-06 in the date is not a score
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.equal(summary.draws, 1);
  assert.equal(summary.winRate, 67); // draws excluded from the rate
});

test('a blowout loss weighs more than a nail-biter at equal mistakes', () => {
  const blowout = weaknessScores(parseLog(
    '2027-01-03 vs A | comms | 3-13 | mistakes 5').entries)[0];
  const close = weaknessScores(parseLog(
    '2027-01-03 vs A | comms | 11-13 | mistakes 5').entries)[0];
  const noScore = weaknessScores(parseLog(
    '2027-01-03 vs A | comms | L | mistakes 5').entries)[0];
  assert.ok(blowout.score > close.score);
  assert.ok(close.score > noScore.score);
});
