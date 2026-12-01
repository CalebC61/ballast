# How functional trainers program — research notes for Ballast

Prepared for Caleb, 1 Dec 2026. This is the evidence behind the engine in `src/engine` and the numbers in `src/data/duration.json`, `src/data/week.json`, and `src/data/timing.json`.

Tags: **[P]** peer-reviewed or an official body (ACSM, WHO, NHS, US Army, HYROX, CrossFit Journal). **[C]** coaching or gym material. **[D]** usage data. **[H]** a search summary, not the full page. **[design]** an engineering choice where no source sets the number.

## Bottom line

1. Functional workouts are mostly timed circuits. In one monitored CrossFit program (66 sessions) the split was AMRAP 27%, rounds-for-time 26%, EMOM 12%, other 9%, simulation 9%, easy aerobic about 17% [S5].
2. The hard conditioning piece is usually 10–20 minutes, not the whole hour [S54]. A measured squad averaged 25.5 minutes of WOD inside a much longer session [S5].
3. Real lifters train about 50 minutes (Strava 50:49; GymStreak median 51, middle half 37–69) and about twice a week [S56, S58]. A 60-minute class is the CrossFit norm [S54].
4. A 60-minute class is roughly 10–15 warm-up, 15–20 strength or skill, 10–20 workout, 5–10 cool-down [S54]. A fixed 5-minute warm-up is short for a 45–60 minute session.
5. The weekly shape that shows up everywhere: 2–3 strength days, some conditioning, easy aerobic days, and hard days separated. Beginners start at 2–3 non-consecutive days [S4, S24, S55].
6. Combining running and lifting does not wipe out muscle or max strength in the best meta-analysis. It blunts explosive strength a little, more in the same session. Put strength first, or separate the sessions by hours [S13, S15, S16].
7. For HYROX, running capacity and endurance volume were the strongest predictors of finish time in the one peer-reviewed study (n = 11). Grip and lifting volume were not [S10]. A hybrid week should be about half run-based.
8. The “10% rule” is not supported by the trial that tested it (10% vs 24% weekly increase: same injury rate) [S18]. A jump over 30% showed only a non-significant trend [S19]. Ballast still uses 10% as a conservative default and does not claim it prevents injury.
9. Ruck load: start near 10% of bodyweight, add distance before load, step about 5 lb, and stay under one third of bodyweight [S41, S53]. The Army says there is no proven army-wide ruck progression [S52].
10. Deloads: coaches say every 4–6 weeks for about a week (athletes reported every 5.6 ± 2.3 weeks). Cut volume. No trial proves one schedule [S22, S23].

## What Ballast does with this

- **Length.** Requested minutes are a target, not a ceiling. The model charges work, rest, a transition, and the warm-up and cool-down, then adds or removes sets and conditioning until the estimate is within `max(3 min, 8%)`. Budgets for 30, 45, and 60 are in `duration.json`. 20 and 90 are interpolated.
- **Week.** Goal (general, strength, hybrid, ruck) and days per week (2–6) pick the template in `week.json`. Rest days are filled in. At most two hard days in a row. Interval, hybrid, and long days are not placed back to back. Hard conditioning stays inside the level cap.
- **Types.** Strength is always on. The other chips rotate through the conditioning slots. If the only chip cannot fill a slot, the nearest legal format is used and marked `PREF_FALLBACK`.
- **Level.** Beginners do not get chippers, death-by, Tabata, or a full race sim. Their intervals use 1:2 to 1:3. Tabata is 8 rounds of 20/10, with 2 minutes between circuits, and no overhead or shoulder work.
- **Load.** The normal step is 10% of effort [S24]. Up to 15% is allowed only when the next bag you own is the only step, and that is flagged `BIG_JUMP`.
- **Run and ruck.** Run volume rises about 10% and never more than 30%, with a lighter week every 4th week. Ruck load starts from bodyweight, stays under one third, and does not go up in the same week as distance. Two slow rucks hold the load down. A bag heavier than the cap is not used; the app asks for a pack.
- **Deload.** Level 1 every 6th week, level 2 every 5th, level 3 every 4th. Also after two hard weeks, two beat-up days, anchor pain, or two missed anchors. Deload volume is about two thirds, and the week does not advance progression.

## Timers

Each format uses one big clock. The phase name (WORK, REST, GET READY, ROUND 3 of 10) sits above it. Overall time, distance, and the logged-round count stay on a smaller line. This matches the way SmartWOD, WODProof, and Gravl split a workout clock from the set logger: the clock owns conditioning, and the set chips own straight sets. [design]

The screen refreshes four times a second. The number itself is `now - start - paused`, so locking the phone does not make the clock run slow. Pause stores the timestamp. Resume adds that gap to the paused total. The running clock is saved in `localStorage` (`ballast.timer`) and comes back after a reload. A timed block can start with a 10 second GET READY. The last three seconds, and each new EMOM interval, play a short beep.

| Format | Big clock | What a tap does | Small line |
| --- | --- | --- | --- |
| For Time, rounds for time, chipper, race order | Counts up | Logs a round and its split | Time cap |
| AMRAP | Counts down the block | Logs a round. After 0:00, +1 rep for the partial round | Rounds done |
| EMOM | Counts down the current minute, then resets | Nothing. The minute advances itself | ROUND n of N, overall time left, this minute's exercise |
| E2MOM | Same, on a 2 minute window | Nothing | Window n of N |
| Tabata, 30/30, intervals | Work countdown, then rest countdown. Work is blue, rest is orange | Nothing | Round n of N, overall time left |
| Straight sets, superset | Rest countdown after a set chip (a superset waits until the round is done) | The chip logs or undoes the set | Session elapsed |
| Run, jog, ruck | Elapsed time | Nothing | Distance and pace |
| Interval run | Work and rest, same as intervals | Nothing | Session elapsed, distance, pace |

## Coach

A generated day should read like a person wrote it. The warm-up uses the same patterns as the main work. A heavy carry does not sit on top of a handles pull. The same pattern does not show up three times. An AMRAP, EMOM, or for-time piece stays at or under 20 minutes. Extra time on a long conditioning day becomes a short strength primer, not a longer grind. The one-line Coach's note says why: lighter legs after squats, a rep added on the main lift, an easy day, a deload. Variety comes from the week seed, not from shuffling every slot. [design]

Starting a preset or a custom workout is what replaces that day in the week. Discard puts the original week back. Only later days that would repeat lower-body work, or the same main muscle inside two days, move. Logged days stay as they were, and a moved day says "Week adjusted".

## Programs

Six programs sit on the same engine. A day is a short warm-up, one or two main lifts, one accessory superset or a short conditioning piece, and a finisher only when the minutes allow. About 50 minutes is the default length [S56, S58, S54]. Load steps about 10% [S24]. Run volume rises about 10% and never more than 30% [S18, S19]. Ruck load stays under a third of bodyweight, and distance goes up before load [S41, S53]. A lighter week lands every 4–6 weeks and cuts volume to about two thirds [S22, S23]. Hard conditioning stays at or under 20 minutes [S54]. The plan only uses equipment the person owns.

- **Foundation.** Three days, eight weeks. For someone new to the sandbag. Strength, a short conditioner, strength. Deload on week 5. [S4, S24, S55]
- **Hyrox.** Four days, twelve weeks, counted back from the event. Intervals, strength, an easy run, race stations. About half the week is running, which is what predicted finish time in the one peer-reviewed HYROX study [S10]. Deload every fourth week. [S9, S13]
- **Sandbag Strength.** Four days, eight weeks. Heavy sandbag and kettlebell-sandbag lifting. Two strength days, an easy day, then strength. Deload on week 5. [S24, S34]
- **Ruck Ready.** Four days, eight weeks. Strength around a long ruck. Distance before load, pack under bodyweight / 3. Deload on week 5. [S41, S52, S53]
- **Engine.** Four days, eight weeks. EMOM, AMRAP, intervals, and Tabata, each piece 10–20 minutes. Deload on week 5. [S5, S39, S54]
- **Hybrid Athlete.** Four days, eight weeks. Strength before the harder run, then easy miles. Same-session running blunts explosive strength a little, so the lift comes first [S13, S15, S16]. Deload on week 5.

Switching programs rebuilds the days that have not been logged. Finished days stay as they were. [design]

## Where the evidence is thin

Sandbag-specific set and rest numbers, the exact 5- and 6-day orders, deload cadence by level, the time-model seconds per rep, 80/20 for recreational athletes, and ruck frequency (Army vs GORUCK disagree). Those are marked [design] in the engine spec. The app should not claim they are proven.

## Sources

**Formats and classes.** [S1] Feito 2018, HIFT definition, https://www.mdpi.com/2075-4663/6/3/76. [S2] HIFT scoping review, https://pmc.ncbi.nlm.nih.gov/articles/PMC9817969/. [S4] Glassman, CrossFit Journal #6 (2003), https://library.crossfit.com/free/pdf/06_03_CF_Template.pdf. [S5] RX CrossFit training load, https://doi.org/10.7752/jpes.2023.05134. [S6] EMOM vs rounds-for-time, https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2024.1511961/pdf. [S9] HYROX sports science report 2025, https://hyrox.com/wp-content/uploads/2025/12/SSAC-Report.pdf. [S34] Ratamess 2018 sandbag circuit, https://pubmed.ncbi.nlm.nih.gov/29351160/. [S54] class-length guides (coaching).

**Strength.** [S24] ACSM 2009 progression, https://pubmed.ncbi.nlm.nih.gov/19204579/. [S27] Schoenfeld 2016 rest, https://pubmed.ncbi.nlm.nih.gov/26605807/. [S28] Grgic 2018 rest, https://pubmed.ncbi.nlm.nih.gov/28933024/. [S29] volume dose-response, https://pubmed.ncbi.nlm.nih.gov/27433992/. [S30] minimum effective dose, https://pubmed.ncbi.nlm.nih.gov/31797219/.

**Running, hybrid, deload.** [S10] Brandt 2025 HYROX, https://pmc.ncbi.nlm.nih.gov/articles/PMC11994925/. [S13] Schumann 2022 concurrent training, https://pubmed.ncbi.nlm.nih.gov/34757594/. [S15] Robineau 2016, https://journals.lww.com/nsca-jscr/Fulltext/2016/03000/Specific_Training_Effects_of_Concurrent_Aerobic.10.aspx. [S16] Eddens 2018 order, https://link.springer.com/article/10.1007/s40279-017-0784-1. [S18] Buist 2008 10% rule RCT, https://pubmed.ncbi.nlm.nih.gov/17940147/. [S19] Nielsen 2014, https://www.jospt.org/doi/full/10.2519/jospt.2014.5164. [S22] Bell 2023 deload Delphi, https://link.springer.com/article/10.1186/s40798-023-00633-0. [S23] deload survey, https://pubmed.ncbi.nlm.nih.gov/38499934/. [S33] Seiler 2010, https://pubmed.ncbi.nlm.nih.gov/20861519/. [S38] NHS Couch to 5K, https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan/. [S39] NASM HIIT, https://www.nasm.org/resource-center/blog/training/hiit-programming-a-trainers-guide-to-building-effective-intervals.

**Ruck.** [S35] Army Public Health Center, https://safety.army.mil/MEDIA/Risk-Management-Magazine/ArtMID/7428/ArticleID/7220/Marching-Toward-Injury-Prevention. [S36] HPRC load carriage, https://www.hprc-online.org/physical-fitness/training-performance/load-carriage-strategies-improve-military-fitness. [S41] GORUCK plans, https://www.goruck.com/blogs/news-stories/rucking-workout-plans. [S52] Army has no validated progression (secondary). [S53] Ruckercise / Cleveland Clinic summary, https://www.ruckercise.com/blogs/rucking/how-much-weight-should-you-ruck-with.

**Usage.** [S56] Strava 2025 via Garmin Rumors. [S58] GymStreak, https://www.gymstreak.com/research/how-lifters-train.
