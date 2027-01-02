# ScrimLoop

Find the weakness costing you rounds, then train it day by day.

Paste your scrim notes and ScrimLoop ranks your recurring weaknesses,
splits the practice time you actually have into focused drill blocks,
and shows the pattern behind the losses by map, side, opponent, agent,
format, and queue. Everything runs locally in your browser: no account, no
upload, and lines it cannot read are flagged, never silently dropped.

One session per line: date, focus tag, result, mistake count.

```
2027-01-03 vs Falcons on Ascent | comms | attack | as Sova | 9-13 | mistakes 6 | late callouts
2027-01-05 AimLab ranked | aim | W | mistakes 2
2027-01-06 scrim vs Nova | comms | L | mistakes 3
```

A score line (`9-13`, your rounds first) fills in the win/loss/draw when
you did not write one, and a blowout loss weighs a little more than a
nail-biter. An explicit W/L always wins over the score. Name the map
(`on Ascent`, or `map: X` for any single-word map) and ScrimLoop adds a
per-map breakdown — record, win rate, mistakes per game, and the weakness
that map keeps exposing — and calls out your weakest map in the coach
summary once it has at least two decided games. Name the side
(`attack` / `defense`, also `atk` / `def` and the Chinese equivalents)
and it adds a per-side breakdown in the same shape, so a team that only
bleeds on attack can see it at a glance. Name the opponent (`vs Falcons`)
and it adds a per-opponent breakdown too, calling out your nemesis — the
team that leads the head-to-head over at least two decided games — and
the weakness they keep punishing. Name your agent (`as Sova`, or
`agent: X` / `hero: X` for any pick in other games) and it adds a
per-agent breakdown, calling out your weakest agent — a losing record
over at least two decided games — and the weakness that pick exposes.
The coach summary also shows recent
form — your last five results and the current win/loss streak (a draw
breaks a streak) — so momentum is visible next to the overall record. Scored games also get
a close-game split — decided by two rounds or fewer vs the rest, with
mistakes per game in each bucket — so a team that only loses the
nail-biters can see its closing problem instead of a general one.
Playing several sessions in one day also gets a same-day split — first
session of the day vs every later one — and the coach summary flags
same-day fatigue when later games drop at least 25 win-rate points
below openers (two decided games in each bucket, so one bad second
game never triggers it): a fatigue problem wants shorter blocks and
breaks, not more drills. Each day's opener also gets a rest-day split —
back-to-back days vs returning after two or more days away — and the
summary flags rust after breaks on the same terms: a rust problem
wants a warm-up block before scrims, not fewer rest days. Label the
stakes — `official` / `tournament`, `scrim`, or `ranked` (Chinese
equivalents accepted) — and it adds a per-format breakdown; when
officials run at least 25 win-rate points below scrims (two decided
games each), the summary flags a pressure drop and names the weakness
that shows up when it counts: that wants stakes reps and routines,
not more mechanics drills. Unlabelled sessions stay out of the
comparison instead of being guessed into a format. Say who you queued
with — `solo queue`, `duo`, `trio`, or `5-stack` / `premade` (Chinese
equivalents accepted) — and it adds a per-queue breakdown; when grouped
games (duo/trio/stack pooled) run at least 25 win-rate points above
solo, or the reverse (two decided games each side), the summary flags
which way you lean and names the weakness on the weaker side: grouped-
only wins want solo reps that build self-reliant defaults, solo-only
wins want call discipline that survives teammates.

One line can name several tags (e.g. `comms + rotation`); its mistakes are
split across them so one bad night cannot inflate every weakness at full
weight. ScrimLoop scores recurring weaknesses (mistakes, weighted up after
losses, decaying with age), labels each trend (worsening / improving /
steady / new, newer half of sessions vs older half), shows a coach summary
(overall W–L record and win rate, per-tag W–L, and a focus-first pick that
boosts worsening weaknesses over merely large improving ones), allocates your practice budget across them in 5-minute
blocks, lays the blocks over the next N days, and exports the plan as a
calendar (.ics) file. Lines it cannot read are flagged, never silently
dropped. Everything runs locally in the browser; no account, no upload.

Tags: aim, comms, utility, rotation, economy, decisions (Chinese keywords
accepted too).

## Run

Serve the folder and open `index.html` (ES modules need http, not file://):

```
python3 -m http.server 8000
```

## Test

```
node --test tests/coach-core.test.mjs
```

## Status / honesty notes

- Built 2027-01-01 as a lightweight entry candidate for the Cloud9 x
  JetBrains hackathon (esports coach tool category; deadline
  2027-01-13 03:00 Beijing time per the official Devpost page, verified
  2027-01-01). Not yet submitted.
- JetBrains-tool requirement: before submitting, open this project in a
  free JetBrains IDE so a genuine `.idea/` is generated by the tool itself.
  Do not hand-fabricate `.idea/` as evidence.
- AI assistance disclosure: this project was built with AI coding
  assistance; disclose per hackathon rules at submission time.
