// ScrimLoop core logic — pure functions, shared by the page and the tests.

export const TAGS = {
  aim:       { label: 'Aim',       keywords: ['aim', 'flick', 'tracking', '瞄准', '枪法'], drill: 'Deathmatch + flick ladder, VOD-check crosshair placement' },
  comms:     { label: 'Comms',     keywords: ['comms', 'callout', 'communication', '沟通', '报点'], drill: 'Callout-only scrims: one voice, timed info relays' },
  utility:   { label: 'Utility',   keywords: ['utility', 'smoke', 'flash', '道具', '烟', '闪'], drill: 'Lineup reps per map, then utility-timing dry runs' },
  rotation:  { label: 'Rotation',  keywords: ['rotation', 'rotate', '转点', '回防'], drill: 'Rotation timing drills from every default setup' },
  economy:   { label: 'Economy',   keywords: ['economy', 'eco', 'buy', '经济', '起枪'], drill: 'Buy-round decision quiz + eco-round set plays' },
  decisions: { label: 'Decisions', keywords: ['decision', 'mid-round', 'calling', '决策', '指挥'], drill: 'Paused-VOD decision review: call it before unpausing' },
};

// Maps a note can name outright ("on Ascent"); an explicit "map: X"
// accepts any single-word map name, for games beyond this list.
export const MAPS = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Sunset', 'Icebox',
  'Breeze', 'Abyss', 'Corrode', 'Mirage', 'Inferno', 'Nuke', 'Ancient',
  'Anubis', 'Dust2', 'Overpass'];

function parseMap(raw) {
  const explicit = raw.match(/\bmap\s*[:=]\s*([A-Za-z][\w-]*)/i);
  if (explicit) {
    const name = explicit[1];
    return name[0].toUpperCase() + name.slice(1);
  }
  const lower = raw.toLowerCase();
  return MAPS.find((m) => new RegExp(`\\b${m.toLowerCase()}\\b`).test(lower)) ?? null;
}

// Side of the map the notes blame: "attack side", "on defense", atk/def,
// or the Chinese equivalents. Bare "def" only counts as a standalone word
// so it never fires inside another word.
function parseSide(raw, lower) {
  if (/\b(attack|offense|atk)\b/.test(lower) || raw.includes('进攻')) return 'attack';
  if (/\b(defense|defence|def)\b/.test(lower) || raw.includes('防守')) return 'defense';
  return null;
}

// Opponent named after "vs" ("vs Falcons on Ascent"). One word only, so
// trailing notes never leak into the name; absent stays null.
function parseOpponent(raw) {
  const m = raw.match(/\bvs\.?\s+([A-Za-z][\w-]*)/i);
  if (!m) return null;
  const name = m[1];
  return name[0].toUpperCase() + name.slice(1);
}

// Agent/character played: "as Sova" (known names only, so "as usual"
// never fires) or an explicit "agent: X" / "hero: X" / "character: X"
// for any single-word pick in other games.
export const AGENTS = ['Jett', 'Reyna', 'Raze', 'Yoru', 'Neon', 'Iso', 'Waylay',
  'Phoenix', 'Sova', 'Breach', 'Skye', 'Fade', 'Gekko', 'Sage', 'Cypher',
  'Killjoy', 'Chamber', 'Deadlock', 'Vyse', 'Brimstone', 'Viper', 'Omen',
  'Astra', 'Harbor', 'Clove'];

function parseAgent(raw) {
  const explicit = raw.match(/\b(?:agent|hero|character)\s*[:=]\s*([A-Za-z][\w-]*)/i);
  if (explicit) {
    const name = explicit[1];
    return name[0].toUpperCase() + name.slice(1);
  }
  const m = raw.match(/\bas\s+([A-Za-z][\w-]*)/i);
  if (!m) return null;
  return AGENTS.find((a) => a.toLowerCase() === m[1].toLowerCase()) ?? null;
}

// Match format / stakes: official (tournament, playoff, qualifier),
// scrim (practice), or ranked queue. Official wins over scrim wording
// ("tournament practice" is still played for keeps); absent stays null
// so unlabelled sessions never pollute the pressure comparison.
function parseFormat(raw, lower) {
  if (/\b(official|tournament|playoff|playoffs|qualifier|elimination|league)\b/.test(lower) ||
      /正式比赛|锦标赛|季后赛|资格赛/.test(raw)) return 'official';
  if (/\b(scrim|scrims|practice)\b/.test(lower) || raw.includes('训练赛')) return 'scrim';
  if (/\branked\b/.test(lower) || raw.includes('排位')) return 'ranked';
  return null;
}

// Party size queued with: solo, duo, trio, or a stack (4/5-stack, full
// stack, premade). Stack wording wins over smaller party words in the
// same line ("duo into a 5-stack lobby" was still played stacked);
// absent stays null so unlabelled sessions never enter the comparison.
function parseQueue(raw, lower) {
  if (/\b(?:[45]|four|five|full)[-\s]?stack\b/.test(lower) ||
      /\b(?:stack|premade)\b/.test(lower) || /四排|五排|车队/.test(raw)) return 'stack';
  if (/\btrio\b/.test(lower) || raw.includes('三排')) return 'trio';
  if (/\bduo\b/.test(lower) || raw.includes('双排')) return 'duo';
  if (/\bsolo(?:q| queue)?\b/.test(lower) || raw.includes('单排')) return 'solo';
  return null;
}

function parseDate(text) {
  let m = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return makeDate(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/); // US MM/DD/YYYY
  if (m) return makeDate(+m[3], +m[1], +m[2]);
  return null;
}

function makeDate(y, mo, d) {
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

export function parseLine(line) {
  const raw = line.trim();
  if (!raw) return null;
  const date = parseDate(raw);
  const lower = raw.toLowerCase();

  // A session can expose several weaknesses at once (e.g. "comms + rotation").
  const tags = Object.entries(TAGS)
    .filter(([, def]) => def.keywords.some((k) => lower.includes(k.toLowerCase())))
    .map(([key]) => key);
  const tag = tags[0] ?? null;

  let result = null;
  if (/(^|[\s|])(w|win|won)([\s|]|$)/i.test(raw) || raw.includes('胜')) result = 'W';
  if (/(^|[\s|])(l|loss|lost)([\s|]|$)/i.test(raw) || raw.includes('负')) result = 'L';

  // Score line, e.g. "9-13" or "13:9" (our rounds first). Strip the date
  // first so 2027-01-03 is never misread as a 1-3 score. An explicit
  // W/L still wins; the score only fills in a missing result.
  const dateless = raw
    .replace(/\d{4}-\d{1,2}-\d{1,2}/, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/, ' ');
  let score = null;
  const sm = dateless.match(/\b(\d{1,2})\s*[-:]\s*(\d{1,2})\b/);
  if (sm) {
    const ours = +sm[1], theirs = +sm[2];
    if (ours <= 30 && theirs <= 30 && (ours || theirs)) {
      score = { ours, theirs, margin: Math.abs(ours - theirs) };
      if (!result) result = ours > theirs ? 'W' : ours < theirs ? 'L' : 'D';
    }
  }

  let mistakes = 1;
  const mm = raw.match(/(?:mistakes?|errors?|失误|错误)\s*[:：]?\s*(\d+)/i) || raw.match(/[x×]\s*(\d+)\s*$/i);
  if (mm) mistakes = Math.max(0, parseInt(mm[1], 10));

  return { raw, date, tag, tags, result, score, mistakes, map: parseMap(raw), side: parseSide(raw, lower), opponent: parseOpponent(raw), agent: parseAgent(raw), format: parseFormat(raw, lower), queue: parseQueue(raw, lower), usable: Boolean(date && tag) };
}

export function parseLog(text) {
  const entries = text.split(/\r?\n/).map(parseLine).filter(Boolean);
  return {
    entries: entries.filter((e) => e.usable),
    flagged: entries.filter((e) => !e.usable).map((e) => e.raw),
  };
}

// Trend per tag: average mistakes in the newer half of its sessions vs
// the older half. Needs at least 2 sessions on different days to call it.
export function trendOf(history) {
  const sorted = [...history].sort((a, b) => a.date - b.date);
  if (sorted.length < 2 || sorted[0].date.getTime() === sorted.at(-1).date.getTime()) {
    return { trend: 'new', trendPct: 0 };
  }
  const mid = Math.floor(sorted.length / 2);
  const avg = (xs) => xs.reduce((sum, x) => sum + x.mistakes, 0) / xs.length;
  const before = avg(sorted.slice(0, mid));
  const after = avg(sorted.slice(mid));
  if (!before) return { trend: after ? 'worsening' : 'steady', trendPct: 0 };
  const pct = Math.round((after - before) / before * 100);
  return { trend: pct >= 20 ? 'worsening' : pct <= -20 ? 'improving' : 'steady', trendPct: pct };
}

// Weakness score per tag: mistakes, weighted up after losses, decaying with age.
export function weaknessScores(entries) {
  if (!entries.length) return [];
  const latest = Math.max(...entries.map((e) => e.date.getTime()));
  const byTag = new Map();
  for (const e of entries) {
    const ageDays = (latest - e.date.getTime()) / 86400000;
    const recency = Math.max(0.5, 1 - ageDays / 60);
    const tags = e.tags?.length ? e.tags : [e.tag];
    // Split a multi-tag session's mistakes across its tags so one bad
    // night cannot inflate every weakness it mentions at full weight.
    const share = e.mistakes / tags.length;
    for (const tag of tags) {
      const cur = byTag.get(tag) || { tag, score: 0, sessions: 0, mistakes: 0, wins: 0, losses: 0, history: [] };
      // A blowout loss says more than a nail-biter: +0.02 per round of
      // margin on top of the 1.5x loss weight, capped at +0.3.
      const marginBoost = e.result === 'L' && e.score
        ? Math.min(0.3, e.score.margin * 0.02) : 0;
      cur.score += share * (e.result === 'L' ? 1.5 + marginBoost : 1) * recency;
      cur.sessions += 1; cur.mistakes += share;
      if (e.result === 'W') cur.wins += 1;
      if (e.result === 'L') cur.losses += 1;
      cur.history.push({ date: e.date, mistakes: share });
      byTag.set(tag, cur);
    }
  }
  for (const cur of byTag.values()) {
    Object.assign(cur, trendOf(cur.history));
    delete cur.history;
  }
  return [...byTag.values()].sort((a, b) => b.score - a.score);
}

// Per-map record: where the team actually bleeds. topTag is the weakness
// named most often on that map (mistake-weighted), so the drill plan can
// be aimed at a map, not just a skill.
export function mapBreakdown(entries) {
  const byMap = new Map();
  for (const e of entries) {
    if (!e.map) continue;
    const cur = byMap.get(e.map) || {
      map: e.map, sessions: 0, wins: 0, losses: 0, draws: 0, mistakes: 0, tagWeight: {},
    };
    cur.sessions += 1; cur.mistakes += e.mistakes;
    if (e.result === 'W') cur.wins += 1;
    if (e.result === 'L') cur.losses += 1;
    if (e.result === 'D') cur.draws += 1;
    const tags = e.tags?.length ? e.tags : [e.tag];
    for (const tag of tags) cur.tagWeight[tag] = (cur.tagWeight[tag] || 0) + e.mistakes / tags.length;
    byMap.set(e.map, cur);
  }
  return [...byMap.values()].map(({ tagWeight, mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return {
      ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: Math.round(mistakes / rest.sessions * 10) / 10,
      topTag: Object.entries(tagWeight).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }).sort((a, b) => b.sessions - a.sessions ||
    (a.winRate ?? 101) - (b.winRate ?? 101) || a.map.localeCompare(b.map));
}

// Per-side record: attack vs defense. topTag is the weakness named most
// often on that side (mistake-weighted), same convention as maps.
export function sideBreakdown(entries) {
  const bySide = new Map();
  for (const e of entries) {
    if (!e.side) continue;
    const cur = bySide.get(e.side) || {
      side: e.side, sessions: 0, wins: 0, losses: 0, draws: 0, mistakes: 0, tagWeight: {},
    };
    cur.sessions += 1; cur.mistakes += e.mistakes;
    if (e.result === 'W') cur.wins += 1;
    if (e.result === 'L') cur.losses += 1;
    if (e.result === 'D') cur.draws += 1;
    const tags = e.tags?.length ? e.tags : [e.tag];
    for (const tag of tags) cur.tagWeight[tag] = (cur.tagWeight[tag] || 0) + e.mistakes / tags.length;
    bySide.set(e.side, cur);
  }
  return [...bySide.values()].map(({ tagWeight, mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return {
      ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: Math.round(mistakes / rest.sessions * 10) / 10,
      topTag: Object.entries(tagWeight).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }).sort((a, b) => a.side.localeCompare(b.side));
}

// Per-opponent record: who keeps beating you, and which weakness they
// punish. topTag uses the same mistake-weighted convention as maps/sides.
export function opponentBreakdown(entries) {
  const byOpponent = new Map();
  for (const e of entries) {
    if (!e.opponent) continue;
    const cur = byOpponent.get(e.opponent) || {
      opponent: e.opponent, sessions: 0, wins: 0, losses: 0, draws: 0, mistakes: 0, tagWeight: {},
    };
    cur.sessions += 1; cur.mistakes += e.mistakes;
    if (e.result === 'W') cur.wins += 1;
    if (e.result === 'L') cur.losses += 1;
    if (e.result === 'D') cur.draws += 1;
    const tags = e.tags?.length ? e.tags : [e.tag];
    for (const tag of tags) cur.tagWeight[tag] = (cur.tagWeight[tag] || 0) + e.mistakes / tags.length;
    byOpponent.set(e.opponent, cur);
  }
  return [...byOpponent.values()].map(({ tagWeight, mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return {
      ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: Math.round(mistakes / rest.sessions * 10) / 10,
      topTag: Object.entries(tagWeight).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }).sort((a, b) => b.sessions - a.sessions ||
    (a.winRate ?? 101) - (b.winRate ?? 101) || a.opponent.localeCompare(b.opponent));
}

// Per-agent record: which pick keeps losing, and which weakness it
// exposes. topTag uses the same mistake-weighted convention as maps.
export function agentBreakdown(entries) {
  const byAgent = new Map();
  for (const e of entries) {
    if (!e.agent) continue;
    const cur = byAgent.get(e.agent) || {
      agent: e.agent, sessions: 0, wins: 0, losses: 0, draws: 0, mistakes: 0, tagWeight: {},
    };
    cur.sessions += 1; cur.mistakes += e.mistakes;
    if (e.result === 'W') cur.wins += 1;
    if (e.result === 'L') cur.losses += 1;
    if (e.result === 'D') cur.draws += 1;
    const tags = e.tags?.length ? e.tags : [e.tag];
    for (const tag of tags) cur.tagWeight[tag] = (cur.tagWeight[tag] || 0) + e.mistakes / tags.length;
    byAgent.set(e.agent, cur);
  }
  return [...byAgent.values()].map(({ tagWeight, mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return {
      ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: Math.round(mistakes / rest.sessions * 10) / 10,
      topTag: Object.entries(tagWeight).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }).sort((a, b) => b.sessions - a.sessions ||
    (a.winRate ?? 101) - (b.winRate ?? 101) || a.agent.localeCompare(b.agent));
}

// Per-format record: official vs scrim vs ranked. A team that wins
// scrims and loses officials has a pressure problem, not a skill one —
// topTag names the weakness that shows up under those stakes.
export function formatBreakdown(entries) {
  const byFormat = new Map();
  for (const e of entries) {
    if (!e.format) continue;
    const cur = byFormat.get(e.format) || {
      format: e.format, sessions: 0, wins: 0, losses: 0, draws: 0, mistakes: 0, tagWeight: {},
    };
    cur.sessions += 1; cur.mistakes += e.mistakes;
    if (e.result === 'W') cur.wins += 1;
    if (e.result === 'L') cur.losses += 1;
    if (e.result === 'D') cur.draws += 1;
    const tags = e.tags?.length ? e.tags : [e.tag];
    for (const tag of tags) cur.tagWeight[tag] = (cur.tagWeight[tag] || 0) + e.mistakes / tags.length;
    byFormat.set(e.format, cur);
  }
  const order = { official: 0, scrim: 1, ranked: 2 };
  return [...byFormat.values()].map(({ tagWeight, mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return {
      ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: Math.round(mistakes / rest.sessions * 10) / 10,
      topTag: Object.entries(tagWeight).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }).sort((a, b) => order[a.format] - order[b.format]);
}

// Per-queue record: solo vs duo vs trio vs stack. A player who only
// wins grouped is leaning on teammates' structure; one who only wins
// solo may be forcing calls that strangers will not follow — topTag
// names the weakness each party size exposes.
export function queueBreakdown(entries) {
  const byQueue = new Map();
  for (const e of entries) {
    if (!e.queue) continue;
    const cur = byQueue.get(e.queue) || {
      queue: e.queue, sessions: 0, wins: 0, losses: 0, draws: 0, mistakes: 0, tagWeight: {},
    };
    cur.sessions += 1; cur.mistakes += e.mistakes;
    if (e.result === 'W') cur.wins += 1;
    if (e.result === 'L') cur.losses += 1;
    if (e.result === 'D') cur.draws += 1;
    const tags = e.tags?.length ? e.tags : [e.tag];
    for (const tag of tags) cur.tagWeight[tag] = (cur.tagWeight[tag] || 0) + e.mistakes / tags.length;
    byQueue.set(e.queue, cur);
  }
  const order = { solo: 0, duo: 1, trio: 2, stack: 3 };
  return [...byQueue.values()].map(({ tagWeight, mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return {
      ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: Math.round(mistakes / rest.sessions * 10) / 10,
      topTag: Object.entries(tagWeight).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }).sort((a, b) => order[a.queue] - order[b.queue]);
}

// Close-game split: scored games decided by two rounds or fewer vs the
// rest. A team that only loses the nail-biters has a closing problem,
// not a general one — avg mistakes shows whether errors spike late.
export function closeGameSplit(entries) {
  const bucket = () => ({ games: 0, wins: 0, losses: 0, draws: 0, mistakes: 0 });
  const close = bucket(), comfortable = bucket();
  for (const e of entries) {
    if (!e.score) continue;
    const b = e.score.margin <= 2 ? close : comfortable;
    b.games += 1; b.mistakes += e.mistakes;
    if (e.result === 'W') b.wins += 1;
    if (e.result === 'L') b.losses += 1;
    if (e.result === 'D') b.draws += 1;
  }
  const finish = ({ mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return { ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: rest.games ? Math.round(mistakes / rest.games * 10) / 10 : null };
  };
  return { close: finish(close), comfortable: finish(comfortable) };
}

// Same-day split: the first session of each day vs every later session
// that day (input order within a day). A team whose later games crater
// has a fatigue/tilt problem, not a skill one — the fix is shorter
// blocks and breaks, not more drills. Days with one session only feed
// the opener bucket, so single-game days never fake a fatigue signal.
export function sameDaySplit(entries) {
  const bucket = () => ({ games: 0, wins: 0, losses: 0, draws: 0, mistakes: 0 });
  const opener = bucket(), later = bucket();
  const seenDays = new Set();
  let multiGameDays = 0;
  const countedLaterDays = new Set();
  for (const e of entries) {
    const key = `${e.date.getFullYear()}-${e.date.getMonth()}-${e.date.getDate()}`;
    const isLater = seenDays.has(key);
    if (isLater && !countedLaterDays.has(key)) {
      countedLaterDays.add(key); multiGameDays += 1;
    }
    seenDays.add(key);
    const b = isLater ? later : opener;
    b.games += 1; b.mistakes += e.mistakes;
    if (e.result === 'W') b.wins += 1;
    if (e.result === 'L') b.losses += 1;
    if (e.result === 'D') b.draws += 1;
  }
  const finish = ({ mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return { ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: rest.games ? Math.round(mistakes / rest.games * 10) / 10 : null };
  };
  return { opener: finish(opener), later: finish(later), multiGameDays };
}

// Rest-day split: each playing day's first session, classified by how
// long since the previous playing day — back-to-back (played yesterday)
// vs after a break (two or more days away). Later same-day sessions are
// excluded (the same-day split covers them) and the first day on record
// has no gap to measure. A team that craters after breaks is rusty, not
// tired: it wants a warm-up block before scrims, not fewer rest days.
export function restSplit(entries) {
  const bucket = () => ({ games: 0, wins: 0, losses: 0, draws: 0, mistakes: 0 });
  const afterBreak = bucket(), backToBack = bucket();
  const openers = [];
  const seenDays = new Set();
  entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.date - b.e.date || a.i - b.i)
    .forEach(({ e }) => {
      const key = `${e.date.getFullYear()}-${e.date.getMonth()}-${e.date.getDate()}`;
      if (seenDays.has(key)) return;
      seenDays.add(key);
      openers.push(e);
    });
  let longestBreak = 0;
  for (let i = 1; i < openers.length; i++) {
    const gap = Math.round((openers[i].date - openers[i - 1].date) / 86400000);
    longestBreak = Math.max(longestBreak, gap - 1);
    const b = gap >= 2 ? afterBreak : backToBack;
    const e = openers[i];
    b.games += 1; b.mistakes += e.mistakes;
    if (e.result === 'W') b.wins += 1;
    if (e.result === 'L') b.losses += 1;
    if (e.result === 'D') b.draws += 1;
  }
  const finish = ({ mistakes, ...rest }) => {
    const decided = rest.wins + rest.losses;
    return { ...rest,
      winRate: decided ? Math.round(rest.wins / decided * 100) : null,
      avgMistakes: rest.games ? Math.round(mistakes / rest.games * 10) / 10 : null };
  };
  return { afterBreak: finish(afterBreak), backToBack: finish(backToBack), longestBreak };
}

// Recent form: last five decided-or-drawn sessions in date order (input
// order breaks same-day ties) plus the current win/loss streak. A draw
// breaks a streak; sessions with no result are simply not counted.
export function formSummary(entries) {
  const played = entries
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.result)
    .sort((a, b) => a.e.date - b.e.date || a.i - b.i)
    .map(({ e }) => e);
  const lastFive = played.slice(-5);
  const count = (r) => lastFive.filter((e) => e.result === r).length;
  let streakType = null, streakCount = 0;
  for (let i = played.length - 1; i >= 0; i--) {
    const r = played[i].result;
    if (r === 'D') break;
    if (streakType === null) { streakType = r; streakCount = 1; }
    else if (r === streakType) streakCount += 1;
    else break;
  }
  return {
    played: played.length,
    lastFive: { wins: count('W'), losses: count('L'), draws: count('D'), games: lastFive.length },
    streakType, streakCount,
  };
}

// One-screen coach summary: overall record plus where to focus first.
// A worsening weakness outranks a merely large but improving one, so the
// focus pick boosts worsening scores and discounts improving ones.
export function coachSummary(entries, scores) {
  const wins = entries.filter((e) => e.result === 'W').length;
  const losses = entries.filter((e) => e.result === 'L').length;
  const draws = entries.filter((e) => e.result === 'D').length;
  const decided = wins + losses;
  const focusScore = (s) => s.score * (s.trend === 'worsening' ? 1.25 : s.trend === 'improving' ? 0.75 : 1);
  const focus = scores.length ? [...scores].sort((a, b) => focusScore(b) - focusScore(a))[0] : null;
  const improving = scores.filter((s) => s.trend === 'improving').map((s) => s.tag);
  // Weakest map needs at least two decided games — one bad night is noise.
  const weakest = mapBreakdown(entries)
    .filter((m) => m.wins + m.losses >= 2)
    .sort((a, b) => a.winRate - b.winRate || b.losses - a.losses)[0] ?? null;
  // Nemesis opponent: same two-decided-games floor, and only call it when
  // they actually lead the head-to-head (win rate under 50%).
  const nemesis = opponentBreakdown(entries)
    .filter((o) => o.wins + o.losses >= 2 && o.winRate < 50)
    .sort((a, b) => a.winRate - b.winRate || b.losses - a.losses)[0] ?? null;
  // Weakest agent: same floor as nemesis — two decided games, losing record.
  const weakestAgent = agentBreakdown(entries)
    .filter((a) => a.wins + a.losses >= 2 && a.winRate < 50)
    .sort((a, b) => a.winRate - b.winRate || b.losses - a.losses)[0] ?? null;
  return {
    sessions: entries.length, wins, losses, draws,
    winRate: decided ? Math.round(wins / decided * 100) : null,
    focusTag: focus?.tag ?? null,
    focusTrend: focus?.trend ?? null,
    improving,
    weakestMap: weakest ? { map: weakest.map, winRate: weakest.winRate, topTag: weakest.topTag } : null,
    nemesis: nemesis ? { opponent: nemesis.opponent, wins: nemesis.wins, losses: nemesis.losses, winRate: nemesis.winRate, topTag: nemesis.topTag } : null,
    weakestAgent: weakestAgent ? { agent: weakestAgent.agent, wins: weakestAgent.wins, losses: weakestAgent.losses, winRate: weakestAgent.winRate, topTag: weakestAgent.topTag } : null,
    formats: formatBreakdown(entries),
    // Pressure callout mirrors fatigue/rust: two decided games in each
    // of official and scrim, and officials at least 25 points worse, so
    // one bad tournament day never triggers it. The fix is pressure
    // reps (stakes scrims, routines), not more mechanics drills.
    pressure: (() => {
      const rows = formatBreakdown(entries);
      const official = rows.find((r) => r.format === 'official');
      const scrim = rows.find((r) => r.format === 'scrim');
      const ok = official && scrim &&
        official.wins + official.losses >= 2 && scrim.wins + scrim.losses >= 2;
      return ok && official.winRate <= scrim.winRate - 25
        ? { officialWinRate: official.winRate, scrimWinRate: scrim.winRate, topTag: official.topTag }
        : null;
    })(),
    queues: queueBreakdown(entries),
    // Party callout mirrors pressure: solo against everything grouped
    // (duo/trio/stack pooled), two decided games each side and a real
    // 25-point gap either way. Grouped-only wins want solo reps that
    // build self-reliant defaults; solo-only wins want call discipline
    // that survives teammates — different fixes, so name the direction.
    party: (() => {
      const rows = queueBreakdown(entries);
      const solo = rows.find((r) => r.queue === 'solo');
      const groupedRows = rows.filter((r) => r.queue !== 'solo');
      const gw = groupedRows.reduce((s, r) => s + r.wins, 0);
      const gl = groupedRows.reduce((s, r) => s + r.losses, 0);
      if (!solo || solo.wins + solo.losses < 2 || gw + gl < 2) return null;
      const groupedWinRate = Math.round(gw / (gw + gl) * 100);
      if (groupedWinRate >= solo.winRate + 25) {
        return { kind: 'grouped-better', soloWinRate: solo.winRate, groupedWinRate, topTag: solo.topTag };
      }
      if (solo.winRate >= groupedWinRate + 25) {
        const topGrouped = [...groupedRows].sort((a, b) => b.sessions - a.sessions)[0];
        return { kind: 'solo-better', soloWinRate: solo.winRate, groupedWinRate, topTag: topGrouped.topTag };
      }
      return null;
    })(),
    form: formSummary(entries),
    closeGames: closeGameSplit(entries),
    sameDay: sameDaySplit(entries),
    rest: restSplit(entries),
    // Rust callout mirrors fatigue: two decided openers in each bucket
    // and a real drop (25+ points) after breaks, so one rusty return
    // never triggers it.
    rust: (() => {
      const { afterBreak, backToBack } = restSplit(entries);
      const ok = afterBreak.wins + afterBreak.losses >= 2 &&
        backToBack.wins + backToBack.losses >= 2;
      return ok && afterBreak.winRate <= backToBack.winRate - 25
        ? { afterBreakWinRate: afterBreak.winRate, backToBackWinRate: backToBack.winRate }
        : null;
    })(),
    // Fatigue callout needs two decided games in each bucket and a real
    // drop (25+ points), so one bad second game never triggers it.
    fatigue: (() => {
      const { opener, later } = sameDaySplit(entries);
      const ok = opener.wins + opener.losses >= 2 && later.wins + later.losses >= 2;
      return ok && later.winRate <= opener.winRate - 25
        ? { openerWinRate: opener.winRate, laterWinRate: later.winRate }
        : null;
    })(),
  };
}

// Split total practice minutes across tags by score, rounded to 5-minute blocks.
export function allocateMinutes(scores, totalMinutes) {
  const totalScore = scores.reduce((s, x) => s + x.score, 0);
  if (!totalScore || totalMinutes <= 0) return scores.map((s) => ({ ...s, minutes: 0 }));
  const alloc = scores.map((s) => ({
    ...s,
    minutes: Math.max(5, Math.round((totalMinutes * s.score / totalScore) / 5) * 5),
  }));
  // Fix rounding drift on the biggest block so the plan sums to the budget.
  const drift = totalMinutes - alloc.reduce((s, x) => s + x.minutes, 0);
  alloc[0].minutes = Math.max(5, alloc[0].minutes + drift);
  return alloc;
}

// Lay the allocation over N days, strongest weakness first each day.
export function buildPlan(scores, { days = 7, minutesPerDay = 60, startDate = new Date() } = {}) {
  const alloc = allocateMinutes(scores, days * minutesPerDay)
    .map((a) => ({ ...a, remaining: a.minutes }));
  const plan = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + d);
    let budget = minutesPerDay;
    const blocks = [];
    for (const a of alloc) {
      if (budget <= 0) break;
      if (a.remaining <= 0) continue;
      const mins = Math.min(budget, a.remaining);
      blocks.push({ tag: a.tag, minutes: mins, drill: TAGS[a.tag].drill });
      a.remaining -= mins; budget -= mins;
    }
    plan.push({ date, blocks });
  }
  return { allocation: alloc.map(({ remaining, ...rest }) => rest), plan };
}

function icsDate(dt, hour = 19) {
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${p(dt.getMonth() + 1)}${p(dt.getDate())}T${p(hour)}0000`;
}

export function planToICS(plan) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ScrimLoop//EN'];
  plan.forEach((day, i) => {
    if (!day.blocks.length) return;
    const summary = day.blocks.map((b) => `${TAGS[b.tag].label} ${b.minutes}m`).join(' + ');
    lines.push('BEGIN:VEVENT', `UID:scrimloop-${i}-${icsDate(day.date)}@scrimloop`,
      `DTSTART:${icsDate(day.date)}`, `SUMMARY:ScrimLoop drills — ${summary}`, 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
