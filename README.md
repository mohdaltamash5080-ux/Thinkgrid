# ThinkGrid

**Think. Solve. Evolve.** A brain gaming platform for memory, logic, arithmetic and reaction time.

![Memory Matrix being played on the landing page](docs/screenshots/memory-matrix.png)

**Play it: [thinkgrid-cyan.vercel.app](https://thinkgrid-cyan.vercel.app)**

- **Eight games**, each dealt from a seed, with eight levels: Memory Matrix, Pattern IQ, Stroop Challenge, Mental Maths,
  Sudoku, Dual N-Back, Logic Detective and Reaction Speed. Guests can play all of them.
- **Scores the server works out for itself.** It deals the round, replays the moves and refuses impossible times.
- **Live matches** for two to four players, with shared puzzles, live scores and Elo ratings.
- **Progress:** XP, streaks, achievements, daily and weekly challenges, leaderboards and analytics.
- **Levels that adapt** to recent rounds, and optional Gemini puzzles and explanations that are checked before anyone sees them.
- **Installs as an app** and plays offline.

| Library | Sudoku |
| --- | --- |
| ![Game library](docs/screenshots/library.png) | ![Sudoku with notes and hints](docs/screenshots/sudoku.png) |

| Live match on a phone | Result |
| --- | --- |
| ![Live match](docs/screenshots/live-match.png) | ![Match result](docs/screenshots/live-result.png) |

| Analytics (sample data) | Leaderboard (sample data) |
| --- | --- |
| ![Analytics](docs/screenshots/analytics.png) | ![Leaderboard](docs/screenshots/leaderboard.png) |

| Dark | Light |
| --- | --- |
| ![Landing page, dark](docs/screenshots/landing-dark.png) | ![Landing page, light](docs/screenshots/landing-light.png) |

## Run it

You need Node.js 20.9 or newer. Without any keys the site runs with accounts switched off.

```bash
npm ci
npm run dev
```

Open http://localhost:3000.

![Dashboard, with sample data](docs/screenshots/dashboard.png)

### Turn on accounts

1. Create a project at [supabase.com](https://supabase.com).
2. In its SQL Editor, paste all of `supabase/setup.sql` and run it once. Updating an existing project? Run only the
   files in `supabase/migrations` that are new to you, in name order.
3. Copy `.env.example` to `.env.local` and fill in the three Supabase variables. The secret key bypasses every
   database rule, so keep it out of chats, screenshots and commits.
4. Under Authentication, URL Configuration, set the Site URL to `http://localhost:3000` and add the redirect URL
   `http://localhost:3000/auth/callback**`. Do the same for your real address when you deploy.
5. Run `npm run check:supabase`. It says what is missing, if anything.
6. Restart `npm run dev`. Next.js reads these variables only when it starts or builds.

**Make emailed links work on any device.** By default, a link must be opened in the browser that asked for it. To lift
that, change the link in two templates under Authentication, Emails:

| Template | Link |
| --- | --- |
| Confirm sign up | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup` |
| Reset password | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery` |

**Email sending.** Supabase's built-in sender is meant for trying things out and is tightly limited. Connect your own
SMTP provider before inviting real players.

**Google sign-in (optional).** Set up the Google provider in Supabase, then set `NEXT_PUBLIC_AUTH_GOOGLE=true`.

### Turn on Gemini (optional)

Without a key, every feature uses the game's own puzzles, explanations and summaries.

1. Get a key from [Google AI Studio](https://aistudio.google.com). Check the prices, the limits, and how each plan uses your data.
2. Put it in `.env.local` as `GEMINI_API_KEY`. Leave `GEMINI_MODEL` blank for `gemini-3.5-flash-lite`.
3. Run `npm run test:gemini`. It makes three real requests and shows how many puzzles passed the solver.
4. Restart the app. `GEMINI_DAILY_LIMIT` caps requests for the whole site, at 200 a day unless you change it.

Gemini features need accounts, because the limits and saved results live in the database.
[How its output is checked](docs/ARCHITECTURE.md#5-adaptive-difficulty-and-gemini).

## Database updates

New files in `supabase/migrations` are applied by `scripts/migrate.mjs` at the end of each production build on Vercel, in
one transaction. If one fails, nothing changes and the release stops. Previews never touch the database.

## Install it as an app

ThinkGrid is a progressive web app, so there is no app store or APK. Open the live site and use **Get the app** on the
landing page or in Settings. On iPhones that means Safari, Share, Add to Home Screen. Installed, it opens in its own
window and keeps all eight games for offline play. Offline rounds are not saved.

`public/sw.js` stores one page and its files. It never stores account pages or API replies.

## Live matches

Open a room, share its code or link, and up to four players get the same puzzle at the same moment. Scores move as people
play. Public rooms change Elo ratings (everyone starts at 1,200) and private ones are friendly. Seven games can be played
live. Sudoku is left out because one player could hold up the rest for half an hour.

Supabase Realtime tells browsers when to look again, and works without setup in a new project. If it is off or blocked,
browsers ask every second or two instead. [How it works](docs/ARCHITECTURE.md#4-multiplayer).

## Stack

In use: Next.js 16, React 19, TypeScript 6, Tailwind CSS 4, shadcn/ui conventions, Motion (the current name of Framer
Motion), Supabase Auth, PostgreSQL and Realtime, Recharts, Zod, Vitest and Playwright.

Optional: the Gemini API.

TypeScript and ESLint are one major version behind their latest releases because the Next.js lint configuration does
not support those yet.

## Tests

```bash
npm run check                    # lint, types, unit and database tests, build
npx playwright install chromium  # once
npm run test:e2e                 # browser tests on desktop and mobile sizes
```

If your machine supplies its own Chromium, set `PLAYWRIGHT_CHROMIUM_PATH` instead of installing one.

- **Unit tests** cover every engine on every level: a flawless round earns full marks and doing nothing earns none.
  Generated puzzles are checked independently, such as re-solving logic cases from the text of their clues.
- **Database tests** run the real migration on an in-process Postgres and confirm that a signed-in player cannot write
  a score, raise their XP or read a seed. Supabase's own roles and `auth` schema are stubbed.
- **Browser tests** play all eight games through their real controls and compare the saved score, use the keyboard alone, go through every account flow, and run accessibility
  checks in both themes. They need no Supabase project or Gemini key, and check what happens when Gemini
  invents figures, sends nonsense or is down: `tests/support/fake-supabase.mjs` stands in for it. That runs
  the real migrations and access rules on a real Postgres engine, but imitates Supabase's web API. It does not prove
  that your own project is configured correctly, so try one sign-up by hand after setting up.

## How the games work

Every game is dealt from a seed, has eight levels, and scores on one scale: a perfect round is worth 300 on level 1 and
1,000 on level 8. Where answers are multiple choice, wrong picks cost enough that guessing averages zero. A round that
scores earns 5 to 55 XP and counts toward the daily streak. Scores show how a game went. They are not a measure of
intelligence or health.

| Game | How a round is made | What the score rewards |
| --- | --- | --- |
| Memory Matrix | A seeded shuffle picks the tiles for five boards, each a level harder than the last | Boards cleared, less a fifth for each mistake |
| Pattern IQ | One of six number rules, or repeating shape and colour cycles, with one element hidden. Each wrong option is tested against every number rule and thrown out if it fits | Correct answers, then speed |
| Stroop Challenge | Twenty words, mostly in conflicting inks, never the same ink twice running | Correct answers and quick reactions |
| Mental Maths | Twelve different questions from templates for the level, always with whole-number answers | Correct answers, then speed |
| Sudoku | A random full grid is emptied cell by cell, keeping a removal only if the solver still finds exactly one solution | Finishing, less hints, then time against par |
| Dual N-Back | Two streams, each with exactly six matches in twenty scored steps | Matches caught less false alarms, so pressing always or never earns nothing |
| Logic Detective | A hidden arrangement, then true clues are added until only one arrangement fits, and unneeded clues removed. The explanation comes from replaying those deductions | Correct answers, then speed |
| Reaction Speed | Random waits and places. Presses under 100 ms after the signal are void, because nobody reacts that fast | Median reaction and accuracy. Decoys from level 4 |

The Sudoku solver is a backtracking search that always fills the cell with the fewest candidates. Asking it for two
solutions is how the generator proves there is only one.

## Progress and fairness

- **Levels:** the first takes 100 XP, and each one after takes 50 more than the last.
- **Challenges:** everyone gets the same puzzle and one try. A day's challenge is worth 25 extra XP and a week's 60, for any score above zero.
- **Leaderboards** use each player's best round, so playing more never beats playing better. Players can opt out in settings.
- **Streaks** end after a missed day. Nothing sells them back, counts down at you or rewards at random.

## API

These endpoints need a signed-in session cookie and a JSON body. Guests never call them.

**`POST /api/rounds`** starts a round. Send `{ "challengeId": "<uuid>" }` instead to use the one try at a challenge.

```json
{ "gameId": "stroop", "level": 3 }
```

Returns `{ "id": "<uuid>", "level": 3, "puzzle": { ... } }`. The puzzle holds what the player may see, never the seed.

**`POST /api/rounds/{id}`** finishes it.

```json
{ "moves": { "answers": [0, 2, null], "times": [640, 712, 2450] } }
```

Returns `score`, `accuracy`, `durationMs`, sometimes `medianReactionMs` and `review`, and
`saved: { xpGained, xp, streak, previousBest, unlocked }`. The shape of `moves` for each game is in `src/server/round-schemas.ts`.

**`POST /api/rounds/{id}/explain`** with `{ "question": 0 }` returns `{ "text": "..." }`, a second explanation of a wrong
answer in a finished round. Limited to 20 a day for each player.

Errors look like `{ "error": { "code": "closed", "message": "..." } }`:

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `bad_request` | The body, or the moves, don't fit |
| 401 | `signed_out` | No valid session |
| 409 | `closed` | Already finished, expired, replaced by a newer round, or not yours |
| 409 | `already_played` | The try at this challenge is used, or the challenge has ended |
| 422 | `implausible` | Faster than the round can be played |
| 429 | `too_many` | More than 60 rounds started in ten minutes |
| 503 | `no_explanation` | Gemini is off, busy, or its reply failed the checks |
| 503 | `unavailable` | The database could not be reached. Safe to send again |

**Live matches.** `POST /api/live` opens a room from `{ "gameId", "level", "isPublic", "maxPlayers" }` and returns
`{ "code" }`. Everything else is an `action`:

| Endpoint | Actions |
| --- | --- |
| `POST /api/live/<code>` | `join`, `sync`, `leave`, `start`, `decline`, `change` (`gameId`, `level`), `invite` (`username`) |
| `POST /api/matches/<id>` | `puzzle`, `progress` (`code`, `moves`), `finish` (`code`, and `moves` unless the answers already sent should stand) |

Room actions reply with the room as that player may see it, and the server's clock.

## Security

- **Scores** are written only by the server, after replaying the round. Seeds never reach the browser.
- **Row Level Security** is on for every table, and column grants hide seeds and opponents' answers even from the API.
- **Sessions** are in cookies that page scripts cannot read. Token signatures are checked on every request.
- **Content Security Policy:** pages with player data run only scripts carrying that reply's nonce.
- **Rate limits** cover sign-in, sign-up, emails, rounds, rooms, invitations and Gemini, counted in Postgres so they hold
  across servers.
- **Input** is checked with Zod for shape and size, then by the game engine for whether it fits the round.
- **Builds stop** if a secret key is given a public name, or if only some of the Supabase variables are set.

Known limits: one person with two accounts can trade rated wins, and a program that plays well at a human pace looks like
a good player. Every round keeps its moves, so both can be looked into later.

## Speed

Measured on the production build with the largest content's paint time, on a simulated slow 4G phone with its processor
slowed four times: 0.6 to 0.8 seconds on every main page, with a layout shift of 0.04 or less. A first visit downloads
about 300 KB. With 10,000 players and 500,000 rounds in Postgres on a two-core machine, the slowest leaderboard takes 64 ms.

## Deploy

1. Import the repository at [vercel.com/new](https://vercel.com/new).
2. Add the Supabase integration from Vercel's Marketplace and connect it to the project. It sets the variables this app
   needs. Without it, set the ones in `.env.example` yourself. Leave `NEXT_PUBLIC_SITE_URL` out unless you use your own domain.
3. Deploy. The build creates the tables in an empty database and applies new migrations from then on.
4. In Supabase, under Authentication, URL Configuration, set the Site URL to your address and add
   `https://<your address>/auth/callback**` as a redirect URL.
5. Before inviting real players, connect an SMTP provider and leave email confirmation on.

`vercel.json` runs server code in Mumbai. Change `regions` to wherever your database is. Supabase pauses free projects
that go unused for about a week, and you can wake one from its dashboard.

**Continuous integration.** `.github/workflows/ci.yml` runs every check and browser test on each push to `main` and on pull
requests. It needs no secrets.

## Decisions and hard parts

- **Engines are pure functions of a seed.** One small number stands for a whole round, so the server can rebuild and
  re-score it, everyone in a challenge or match gets the same puzzle, and a guest runs the same code in the browser.
- **A live score can leak answers.** If a player could send a guess, see the score, then change it, they could try every
  option. So answers in a match are locked in as they arrive.
- **Realtime is a doorbell, not a source of truth.** Its messages only say "look again". Regular requests carry on
  underneath, so a blocked socket makes a match slightly slower, not broken.
- **No scheduled jobs.** The first request to notice that a match is over settles it, under a row lock, in one transaction.
- **Gemini is never trusted.** Its logic puzzles must be solved by the same solver, with exactly one answer, or they are
  thrown away. With no key, or a bad reply, the built-in version is what players see.
- **Postgres reorders JSON.** It returns object keys in its own order, so comparing stored answers as text would have
  called honest players cheats. The comparison ignores order.
- **The leaderboard read every round ever played.** A load test with half a million rounds showed it, and a small table of
  personal bests made it nine times faster.

## Design

Two accents, each with one meaning everywhere: cyan is something the game shows you, violet is something you do. Tokens
are in `src/app/globals.css`. The light theme uses darker versions of both to keep text readable.

## More

[Architecture, database design and checklist](docs/ARCHITECTURE.md).
