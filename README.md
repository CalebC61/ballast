# Ballast

Ballast is a personal sandbag and functional-training app. It builds the session, snaps the load to bags you actually own, and progresses from how the work felt. Runs, jogs, rucks, carries and interval pieces sit next to the lifting.

It is a phone-first PWA: React, Vite and TypeScript, with everything stored in `localStorage` on the device. There is no account and no server.

## Train

The Train tab shows the week, the next session and a couple of alternatives. Generate a session from the program, log cardio or a ruck (GPS while the app is open, or type the distance), or build a workout by hand.

During a workout you log sets, rest with a timer, replace or remove a move, then save. Unfinished sets are left out. Easy / Right / Hard still feeds the progression engine.

## Also on the phone

- **Progress** — week, level, streak, sets by muscle, latest sessions including cardio
- **Feed** — your own sessions. Friends and groups are not wired up
- **Library** — the exercise list, the two programs, and workouts you save
- **Profile** — body weight, units, sandbags, kettlebells, training settings, rest notifications, JSON backup and CSV log

## Scripts

```bash
npm install
npm test
npm run dev
npm run build
```

GitHub Pages builds on pull requests and deploys only when `main` is updated, so a review build does not replace the live site.
