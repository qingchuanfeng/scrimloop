import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLog, weaknessScores, allocateMinutes, buildPlan, planToICS, trendOf, coachSummary, mapBreakdown, sideBreakdown, opponentBreakdown, agentBreakdown, formatBreakdown, queueBreakdown, formSummary, closeGameSplit, sameDaySplit, restSplit } from '../coach-core.js';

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

test('map names parse from "on Ascent" or explicit "map: X", absent stays null', () => {
  const { entries } = parseLog([
    '2027-01-03 vs Falcons on Ascent | comms | 9-13 | mistakes 6',
    '2027-01-04 vs Nova | aim | W | map: pearl | mistakes 2',
    '2027-01-05 vs Nova | rotation | L | mistakes 3',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.map), ['Ascent', 'Pearl', null]);
});

test('map breakdown aggregates record, mistakes, and the map\'s top weakness', () => {
  const { entries } = parseLog([
    '2026-12-28 vs Falcons on Ascent | comms | 9-13 | mistakes 6',
    '2027-01-02 scrim vs Nova on Ascent | comms | L | mistakes 3',
    '2027-01-03 vs Nova on Ascent | comms + rotation | 5-13 | mistakes 8',
    '2027-01-02 vs Nova on Lotus | rotation | 11-13 | mistakes 4',
    '2027-01-04 vs Nova on Lotus | aim | 13-9 | mistakes 2',
  ].join('\n'));
  const maps = mapBreakdown(entries);
  assert.equal(maps[0].map, 'Ascent'); // most sessions first
  assert.deepEqual(
    { s: maps[0].sessions, w: maps[0].wins, l: maps[0].losses, wr: maps[0].winRate, avg: maps[0].avgMistakes, top: maps[0].topTag },
    { s: 3, w: 0, l: 3, wr: 0, avg: 5.7, top: 'comms' });
  assert.equal(maps[1].winRate, 50);
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.deepEqual(summary.weakestMap, { map: 'Ascent', winRate: 0, topTag: 'comms' });
  // One decided game is noise: no weakest-map call yet.
  const thin = parseLog('2027-01-03 vs A on Bind | aim | L | mistakes 5').entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).weakestMap, null);
});

test('English UI forces en-US dates and ships zero Chinese characters', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /toLocaleDateString\('en-US'/);
  assert.doesNotMatch(html, /toLocaleDateString\(undefined/);
  assert.equal((html.match(/[\u4e00-\u9fff]/g) || []).length, 0);
  // Legacy mixed sample in localStorage is migrated by hash.
  assert.match(html, /LEGACY_SAMPLE_HASHES/);
  assert.equal(new Date(2027, 0, 1).toLocaleDateString('en-US',
    { weekday: 'short', month: 'short', day: 'numeric' }), 'Fri, Jan 1');
});

test('side parses attack/defense (incl. atk/def and Chinese), absent stays null', () => {
  const { entries } = parseLog([
    '2027-01-03 vs Falcons | comms | attack | 9-13 | mistakes 6',
    '2027-01-04 vs Nova | rotation | def | L | mistakes 3',
    '2027-01-05 vs Nova | aim | W | mistakes 2',
    '2027-01-06 训练赛 沟通 | 进攻 | 负 | 失误 4',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.side), ['attack', 'defense', null, 'attack']);
});

test('side breakdown aggregates record, mistakes, and top weakness per side', () => {
  const { entries } = parseLog([
    '2027-01-02 vs A | comms | attack | 9-13 | mistakes 6',
    '2027-01-03 vs B | comms + rotation | attack | 5-13 | mistakes 8',
    '2027-01-04 vs C | rotation | defense | 13-9 | mistakes 2',
  ].join('\n'));
  const sides = sideBreakdown(entries);
  assert.deepEqual(sides.map((s) => s.side), ['attack', 'defense']);
  assert.deepEqual(
    { s: sides[0].sessions, w: sides[0].wins, l: sides[0].losses, wr: sides[0].winRate, avg: sides[0].avgMistakes, top: sides[0].topTag },
    { s: 2, w: 0, l: 2, wr: 0, avg: 7, top: 'comms' });
  assert.equal(sides[1].winRate, 100);
});

test('opponent parses from "vs X", absent stays null', () => {
  const { entries } = parseLog([
    '2027-01-03 vs Falcons on Ascent | comms | 9-13 | mistakes 6',
    '2027-01-04 scrim vs. nova | aim | W | mistakes 2',
    '2027-01-05 AimLab ranked | aim | W | mistakes 1',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.opponent), ['Falcons', 'Nova', null]);
});

test('opponent breakdown aggregates record and names the nemesis', () => {
  const { entries } = parseLog([
    '2027-01-02 vs Nova on Lotus | rotation | 11-13 | mistakes 4',
    '2027-01-03 vs Nova on Ascent | comms + rotation | 5-13 | mistakes 8',
    '2027-01-04 vs Falcons | comms | 13-9 | mistakes 2',
    '2027-01-05 vs Falcons | aim | 13-7 | mistakes 1',
  ].join('\n'));
  const opps = opponentBreakdown(entries);
  assert.equal(opps.length, 2);
  const nova = opps.find((o) => o.opponent === 'Nova');
  assert.deepEqual(
    { s: nova.sessions, w: nova.wins, l: nova.losses, wr: nova.winRate, avg: nova.avgMistakes, top: nova.topTag },
    { s: 2, w: 0, l: 2, wr: 0, avg: 6, top: 'rotation' });
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.deepEqual(summary.nemesis,
    { opponent: 'Nova', wins: 0, losses: 2, winRate: 0, topTag: 'rotation' });
  // One loss is noise, and a winning head-to-head is never a nemesis.
  const thin = parseLog('2027-01-03 vs A | aim | L | mistakes 5').entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).nemesis, null);
  const ahead = parseLog([
    '2027-01-03 vs A | aim | W | mistakes 2',
    '2027-01-04 vs A | aim | L | mistakes 3',
  ].join('\n')).entries;
  assert.equal(coachSummary(ahead, weaknessScores(ahead)).nemesis, null);
});

test('recent form counts the last five results and the current streak', () => {
  const { entries } = parseLog([
    '2026-12-20 vs A | aim | W | mistakes 1',
    '2026-12-21 vs B | aim | W | mistakes 1',
    '2026-12-28 vs Falcons on Ascent | comms | attack | 9-13 | mistakes 6',
    '2026-12-30 AimLab ranked | aim | W | mistakes 2',
    '2027-01-02 vs Nova on Lotus | rotation | defense | 11-13 | mistakes 4',
    '2027-01-02 scrim vs Nova on Ascent | comms | L | mistakes 3',
    '2027-01-03 vs Nova on Ascent | comms + rotation | attack | 5-13 | mistakes 8',
  ].join('\n'));
  const form = formSummary(entries);
  assert.equal(form.played, 7);
  // Last five: L W L L L — the two early wins fall out of the window.
  assert.deepEqual(form.lastFive, { wins: 1, losses: 4, draws: 0, games: 5 });
  assert.equal(form.streakType, 'L');
  assert.equal(form.streakCount, 3);
  assert.deepEqual(coachSummary(entries, weaknessScores(entries)).form, form);
});

test('a draw breaks the streak; result-less lines are not counted', () => {
  const { entries } = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-02 vs B | aim | W | mistakes 1',
    '2027-01-03 vs C | aim | 12-12 | mistakes 2',
    '2027-01-04 vs D | aim | mistakes 2',
  ].join('\n'));
  const form = formSummary(entries);
  assert.equal(form.played, 3);
  assert.deepEqual(form.lastFive, { wins: 2, losses: 0, draws: 1, games: 3 });
  assert.equal(form.streakType, null);
  assert.equal(form.streakCount, 0);
  // Out-of-order lines are sorted by date before streaks are read.
  const shuffled = parseLog([
    '2027-01-03 vs C | aim | L | mistakes 2',
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-02 vs B | aim | L | mistakes 2',
  ].join('\n')).entries;
  assert.equal(formSummary(shuffled).streakCount, 2);
  assert.equal(formSummary([]).lastFive.games, 0);
});

test('close-game split separates nail-biters from comfortable games', () => {
  const { entries } = parseLog([
    '2027-01-01 vs A | comms | 11-13 | mistakes 6',
    '2027-01-02 vs B | comms | 13-11 | mistakes 4',
    '2027-01-03 vs C | aim | 12-12 | mistakes 5',
    '2027-01-04 vs D | aim | 13-5 | mistakes 1',
    '2027-01-05 vs E | aim | 5-13 | mistakes 7',
    '2027-01-06 vs F | aim | W | mistakes 2',
  ].join('\n'));
  const split = closeGameSplit(entries);
  // Margin 2 counts as close; the unscored win is in neither bucket.
  assert.deepEqual(split.close,
    { games: 3, wins: 1, losses: 1, draws: 1, winRate: 50, avgMistakes: 5 });
  assert.deepEqual(split.comfortable,
    { games: 2, wins: 1, losses: 1, draws: 0, winRate: 50, avgMistakes: 4 });
  assert.deepEqual(coachSummary(entries, weaknessScores(entries)).closeGames, split);
  const empty = closeGameSplit([]);
  assert.equal(empty.close.games, 0);
  assert.equal(empty.close.winRate, null);
  assert.equal(empty.close.avgMistakes, null);
});

test('agent breakdown tracks the pick and calls out the weakest agent', () => {
  const { entries } = parseLog([
    '2026-12-28 vs Falcons on Ascent | comms | attack | as Sova | 9-13 | mistakes 6',
    '2027-01-02 vs Nova on Lotus | rotation | defense | as Killjoy | 11-13 | mistakes 4',
    '2027-01-03 vs Nova on Ascent | comms + rotation | attack | as sova | 5-13 | mistakes 8',
    '2027-01-04 vs Falcons | aim | agent: Wraith | 13-9 | mistakes 2',
    '2027-01-05 vs Falcons | aim | W | mistakes 1 | played as usual',
  ].join('\n'));
  // Known names match case-insensitively, agent: X accepts any pick, and
  // "as usual" is not an agent.
  assert.deepEqual(entries.map((e) => e.agent),
    ['Sova', 'Killjoy', 'Sova', 'Wraith', null]);
  const agents = agentBreakdown(entries);
  const sova = agents.find((a) => a.agent === 'Sova');
  assert.deepEqual(
    { s: sova.sessions, w: sova.wins, l: sova.losses, wr: sova.winRate, avg: sova.avgMistakes, top: sova.topTag },
    { s: 2, w: 0, l: 2, wr: 0, avg: 7, top: 'comms' });
  assert.deepEqual(coachSummary(entries, weaknessScores(entries)).weakestAgent,
    { agent: 'Sova', wins: 0, losses: 2, winRate: 0, topTag: 'comms' });
  // One loss is noise; a winning pick is never the weakest agent.
  const thin = parseLog('2027-01-03 vs A | aim | as Jett | L | mistakes 5').entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).weakestAgent, null);
  const ahead = parseLog([
    '2027-01-03 vs A | aim | as Jett | W | mistakes 2',
    '2027-01-04 vs A | aim | as Jett | L | mistakes 3',
  ].join('\n')).entries;
  assert.equal(coachSummary(ahead, weaknessScores(ahead)).weakestAgent, null);
});

test('same-day split separates openers from later games and flags fatigue', () => {
  const { entries } = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-01 vs B | comms | L | mistakes 6',
    '2027-01-02 vs C | aim | W | mistakes 2',
    '2027-01-02 vs D | comms | L | mistakes 7',
    '2027-01-03 vs E | aim | W | mistakes 1',
  ].join('\n'));
  const split = sameDaySplit(entries);
  assert.equal(split.multiGameDays, 2);
  assert.deepEqual(split.opener,
    { games: 3, wins: 3, losses: 0, draws: 0, winRate: 100, avgMistakes: 1.3 });
  assert.deepEqual(split.later,
    { games: 2, wins: 0, losses: 2, draws: 0, winRate: 0, avgMistakes: 6.5 });
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.deepEqual(summary.sameDay, split);
  assert.deepEqual(summary.fatigue, { openerWinRate: 100, laterWinRate: 0 });
  // One bad second game is noise; single-game days never flag fatigue.
  const thin = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-01 vs B | comms | L | mistakes 6',
  ].join('\n')).entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).fatigue, null);
  const singles = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-02 vs B | aim | L | mistakes 6',
  ].join('\n')).entries;
  assert.equal(sameDaySplit(singles).later.games, 0);
  assert.equal(sameDaySplit(singles).later.winRate, null);
  assert.equal(coachSummary(singles, weaknessScores(singles)).fatigue, null);
  // Later games holding up is not fatigue either.
  const fresh = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-01 vs B | aim | W | mistakes 2',
    '2027-01-02 vs C | aim | L | mistakes 3',
    '2027-01-02 vs D | aim | W | mistakes 2',
  ].join('\n')).entries;
  assert.equal(coachSummary(fresh, weaknessScores(fresh)).fatigue, null);
});

test('rest-day split separates rusty returns from back-to-back openers', () => {
  const { entries } = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-02 vs B | aim | W | mistakes 2',
    '2027-01-03 vs C | aim | W | mistakes 1',
    '2027-01-03 vs D | comms | L | mistakes 9',
    '2027-01-06 vs E | comms | L | mistakes 7',
    '2027-01-09 vs F | comms | L | mistakes 6',
  ].join('\n'));
  const split = restSplit(entries);
  // First day on record has no gap; the same-day second game is excluded;
  // Jan 6 (3 days after Jan 3) and Jan 9 (3 days after Jan 6) are returns.
  assert.deepEqual(split.backToBack,
    { games: 2, wins: 2, losses: 0, draws: 0, winRate: 100, avgMistakes: 1.5 });
  assert.deepEqual(split.afterBreak,
    { games: 2, wins: 0, losses: 2, draws: 0, winRate: 0, avgMistakes: 6.5 });
  assert.equal(split.longestBreak, 2);
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.deepEqual(summary.rest, split);
  assert.deepEqual(summary.rust, { afterBreakWinRate: 0, backToBackWinRate: 100 });
  // One rusty return is noise; returning sharp is not rust.
  const thin = parseLog([
    '2027-01-01 vs A | aim | W | mistakes 1',
    '2027-01-02 vs B | aim | W | mistakes 1',
    '2027-01-05 vs C | aim | L | mistakes 6',
  ].join('\n')).entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).rust, null);
  assert.equal(restSplit(thin).afterBreak.games, 1);
  const sharp = parseLog([
    '2027-01-01 vs A | aim | L | mistakes 4',
    '2027-01-02 vs B | aim | L | mistakes 4',
    '2027-01-03 vs C | aim | W | mistakes 2',
    '2027-01-06 vs D | aim | W | mistakes 1',
    '2027-01-09 vs E | aim | W | mistakes 1',
  ].join('\n')).entries;
  assert.equal(coachSummary(sharp, weaknessScores(sharp)).rust, null);
  // A single day on record classifies nothing.
  const oneDay = parseLog('2027-01-01 vs A | aim | W | mistakes 1').entries;
  assert.equal(restSplit(oneDay).afterBreak.games, 0);
  assert.equal(restSplit(oneDay).backToBack.winRate, null);
});

test('format breakdown separates officials from scrims and flags pressure', () => {
  const { entries } = parseLog([
    '2027-01-01 scrim vs A | comms | W | mistakes 2',
    '2027-01-02 scrim vs B | aim | W | mistakes 1',
    '2027-01-03 official vs C | comms | L | mistakes 7',
    '2027-01-04 tournament vs D | comms + rotation | L | mistakes 8',
    '2027-01-05 ranked | aim | W | mistakes 2',
    '2027-01-06 vs E | aim | L | mistakes 3',
    '2027-01-07 训练赛 沟通 | 胜 | 失误 2',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.format),
    ['scrim', 'scrim', 'official', 'official', 'ranked', null, 'scrim']);
  const rows = formatBreakdown(entries);
  assert.deepEqual(rows.map((r) => r.format), ['official', 'scrim', 'ranked']);
  const official = rows[0];
  assert.deepEqual(
    { s: official.sessions, w: official.wins, l: official.losses, wr: official.winRate, avg: official.avgMistakes, top: official.topTag },
    { s: 2, w: 0, l: 2, wr: 0, avg: 7.5, top: 'comms' });
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.deepEqual(summary.formats, rows);
  assert.deepEqual(summary.pressure,
    { officialWinRate: 0, scrimWinRate: 100, topTag: 'comms' });
  // One official loss is noise; officials holding up is not pressure.
  const thin = parseLog([
    '2027-01-01 scrim vs A | aim | W | mistakes 1',
    '2027-01-02 scrim vs B | aim | W | mistakes 1',
    '2027-01-03 official vs C | aim | L | mistakes 6',
  ].join('\n')).entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).pressure, null);
  const clutch = parseLog([
    '2027-01-01 scrim vs A | aim | L | mistakes 4',
    '2027-01-02 scrim vs B | aim | L | mistakes 4',
    '2027-01-03 official vs C | aim | W | mistakes 1',
    '2027-01-04 official vs D | aim | W | mistakes 1',
  ].join('\n')).entries;
  assert.equal(coachSummary(clutch, weaknessScores(clutch)).pressure, null);
});

test('queue breakdown separates solo from grouped and flags party lean', () => {
  const { entries } = parseLog([
    '2027-01-01 ranked solo queue | comms | L | mistakes 7',
    '2027-01-02 soloq ranked | comms + rotation | L | mistakes 8',
    '2027-01-03 duo ranked | aim | W | mistakes 2',
    '2027-01-04 trio ranked | aim | W | mistakes 1',
    '2027-01-05 5-stack scrim vs Nova | rotation | W | mistakes 2',
    '2027-01-06 vs Falcons | aim | L | mistakes 3',
    '2027-01-07 单排 沟通 | 负 | 失误 6',
    '2027-01-08 五排 枪法 | 胜 | 失误 1',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.queue),
    ['solo', 'solo', 'duo', 'trio', 'stack', null, 'solo', 'stack']);
  const rows = queueBreakdown(entries);
  assert.deepEqual(rows.map((r) => r.queue), ['solo', 'duo', 'trio', 'stack']);
  const solo = rows[0];
  assert.deepEqual(
    { s: solo.sessions, w: solo.wins, l: solo.losses, wr: solo.winRate, top: solo.topTag },
    { s: 3, w: 0, l: 3, wr: 0, top: 'comms' });
  const summary = coachSummary(entries, weaknessScores(entries));
  assert.deepEqual(summary.queues, rows);
  assert.deepEqual(summary.party,
    { kind: 'grouped-better', soloWinRate: 0, groupedWinRate: 100, topTag: 'comms' });
  // Reverse lean: sharper alone than grouped.
  const lone = parseLog([
    '2027-01-01 solo queue | aim | W | mistakes 1',
    '2027-01-02 solo queue | aim | W | mistakes 2',
    '2027-01-03 duo | comms | L | mistakes 6',
    '2027-01-04 premade | comms | L | mistakes 7',
  ].join('\n')).entries;
  assert.deepEqual(coachSummary(lone, weaknessScores(lone)).party,
    { kind: 'solo-better', soloWinRate: 100, groupedWinRate: 0, topTag: 'comms' });
  // One solo loss is noise; an even split leans neither way.
  const thin = parseLog([
    '2027-01-01 solo queue | aim | L | mistakes 5',
    '2027-01-02 duo | aim | W | mistakes 1',
    '2027-01-03 duo | aim | W | mistakes 1',
  ].join('\n')).entries;
  assert.equal(coachSummary(thin, weaknessScores(thin)).party, null);
  const even = parseLog([
    '2027-01-01 solo queue | aim | W | mistakes 1',
    '2027-01-02 solo queue | aim | L | mistakes 4',
    '2027-01-03 duo | aim | W | mistakes 1',
    '2027-01-04 duo | aim | L | mistakes 4',
  ].join('\n')).entries;
  assert.equal(coachSummary(even, weaknessScores(even)).party, null);
});
