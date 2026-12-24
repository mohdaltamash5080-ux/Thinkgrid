# ThinkGrid architecture

Everything here is in the repository now, except the unticked items in the checklist.

## 1. Overview

```mermaid
flowchart LR
  subgraph Browser
    UI[React components]
    E1[Game engines]
    UI --> E1
  end
  subgraph Vercel["Next.js on Vercel"]
    P[Prerendered landing page]
    ACC[Sign-in actions and dashboard]
    API[Rounds API]
    E2[Same game engines]
    API --> E2
  end
  subgraph Supabase
    AUTH[Auth]
    DB[(PostgreSQL and RLS)]
    RT[Realtime]
  end
  GEM[Gemini API]
  P --> UI
  UI -->|start round, submit moves| API
  UI -->|forms| ACC
  ACC -->|sessions| AUTH
  ACC -->|reads as the player, under RLS| DB
  RT -->|look again| UI
  API -->|secret key| DB
  API -->|something changed| RT
  API -->|server-side key, within a daily budget| GEM
```

### The central decision: engines are pure functions of a seed

Each game in `src/games` is plain TypeScript with no React, clock or global randomness, and lint rules enforce that.
The same code runs in the browser for instant feedback and on the server to check the result.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant D as Database
  B->>S: Start a round
  S->>D: Save the session with a random seed and expiry
  S-->>B: The puzzle, without the seed or the answers
  B->>S: The moves and their timings
  S->>S: Rebuild the round from the seed, replay the moves
  S->>D: Save the score, XP and streak in one transaction
  S-->>B: The verified result
```

The browser never sends a score, only moves. Guests, the landing page and the daily puzzle run entirely in the browser,
which is fine because nothing there is saved or ranked.

The server also checks that the moves could have happened:

- A round can be saved once, before it expires. A database lock settles two simultaneous attempts.
- Every engine reports the least time its moves could have taken. Anything faster than the time that really passed is refused.
- If the browser claims a much shorter time than the server measured, the server's time is used, so hiding time earns nothing.
- Starting a round closes the player's last open one in that game.

Achievements are checked right after a round is saved. If that step fails the round still counts, and the next round
awards whatever was missed. Challenges need no scheduled job: the first visit of a day or week creates the row, and a
unique constraint makes sure there is only one.

**What this does not stop.** A program can still play well. Pattern IQ, Sudoku and Logic Detective hold their answers back
until the round is over, though a solver can work them out. The other five have to show the answer in some form, because
showing it is the game, and Reaction Speed relies on timing that only the browser sees. The checks above deter casual
cheating. They do not make it impossible, which matters for the leaderboards. Someone with
two accounts could also see a challenge on one and play it on the other. Moves are kept with every score, so suspicious
rounds can be looked into later.

### Accounts

- All sign-in work happens in server actions. The browser never reads data from Supabase directly. Only a match room loads its Realtime client.
- `src/proxy.ts` renews expired sessions and redirects. It is a convenience, not the lock: each protected page checks
  the token's signature itself through `requireUserId`, and Row Level Security applies to every query after that.
- The dashboard reads as the player with the publishable key. The secret key is used for one thing so far, counting rate limits.
- Sign-up and password reset answer the same way whether or not an address has an account.
- Attempts are limited by connection, and emails by recipient too, so nobody can fill another person's inbox.
- Links in emails are built from `NEXT_PUBLIC_SITE_URL`, never from the request's host, which a visitor can forge.
- With no Supabase variables, the site runs without accounts. With only some, or with a secret key in a public
  variable, the build stops and says what to fix.

## 2. Folder structure

```
src/
  app/                 Pages, layout, error and 404 screens
    (auth)/            Sign in, sign up, password reset
    (app)/             Dashboard, games, challenges, leaderboard, analytics, profile, settings
    api/rounds/        Start and finish a round
    auth/callback/     Where Google and emailed links return to
  components/
    ui/                shadcn-style primitives
    layout/            Header, footer, logo, theme switch
    landing/           Landing page sections
    auth/              Account forms
    dashboard/         Dashboard panels
    games/             Pieces shared between the landing page and the games
    play/              One screen per game, and the shell around them: levels, countdown, saving, results
    library/           Search and filters
    live/              Lobby, room, scoreboard and match
    pwa/               Installing, and offline play
    challenges/        The start screen of a challenge
    charts/            Charts, with a table of the same numbers under each
    rankings/          The table shared by leaderboards and challenges
    profile/           Picture, profile form, account deletion
  config/              Site text and the game catalogue
  games/               Pure engines and their tests
    core/              Seeded random numbers, the contract every engine meets, scoring
    registry.ts        All engines, for the server
    loaders.ts         One engine at a time, for guests
  server/              Server only: sessions, sign-in actions, rounds, rate limits, dashboard queries.
                       Gemini, live matches
  lib/ai/              The Gemini request, its prompts, and the checks on its replies
  lib/                 Small shared helpers, form rules, environment checks, database types
  proxy.ts             Session renewal and redirects
supabase/migrations/   Database schema
tests/db/              Runs the migration on an in-process Postgres
tests/e2e/             Browser tests
tests/support/         Stand-in Supabase server for the browser tests
```

## 3. Database

The full definition is in [`supabase/migrations`](../supabase/migrations).

```mermaid
erDiagram
  profiles ||--|| player_progress : has
  profiles ||--o{ game_sessions : plays
  games ||--o{ game_sessions : "played in"
  game_sessions ||--o| game_scores : produces
  profiles ||--o{ user_achievements : unlocks
  achievements ||--o{ user_achievements : "unlocked as"
  games ||--o{ challenges : "featured in"
  challenges ||--o{ challenge_attempts : receives
  game_sessions ||--o| challenge_attempts : "is the attempt"
  profiles ||--o{ multiplayer_rooms : hosts
  multiplayer_rooms ||--o{ room_members : contains
  multiplayer_rooms ||--o{ room_invitations : sends
  multiplayer_rooms ||--o{ multiplayer_matches : runs
  multiplayer_matches ||--o{ match_players : between
  game_sessions ||--o| match_players : "scored by"
  profiles ||--o{ player_rankings : "rated per game"
  profiles ||--o{ player_bests : "best per game"
  profiles ||--o{ performance_history : "summarised daily"
```

| Decision | Reason |
| --- | --- |
| `profiles` is separate from `player_progress` | Players may edit their name but never their XP or streak. |
| Players have no insert rights on scores, ratings or matches | Only the server writes them, after replaying the moves. |
| `seed` columns are withheld by column grants | A seed gives away the answers. |
| `game_scores` uses a composite foreign key | It carries user and game ids for fast rankings; the key stops them disagreeing with the session. |
| Daily and weekly challenges share one table | They differ only in cadence and start date. |
| Level is not stored | It is computed from XP, so the two cannot disagree. |
| Global rank adds up the best round per game | Playing more often cannot beat playing better. |
| A challenge try is recorded at the start, not the end | Nobody can look at the shared puzzle and start again. |
| Challenge seeds are random, and only the game is predictable | Tomorrow's game can be worked out from the code. Its puzzle cannot. |
| Reports are grouped in the database | A year of play reaches the page as a few dozen rows. |
| Rate limits live in Postgres | One atomic upsert does the job, with no extra service to run or pay for. |

## 4. Multiplayer

```mermaid
sequenceDiagram
  participant A as Asha
  participant S as Server
  participant D as Database
  participant B as Ben
  A->>S: Start
  S->>D: One seed, one session each, start time six seconds ahead
  S-->>B: Realtime: look again
  Note over A,B: Both count down on the server's clock
  A->>S: Puzzle
  B->>S: Puzzle
  S-->>A: Handed over about a second early at most
  S-->>B: The same puzzle
  loop After each answer
    A->>S: Answers so far
    S->>D: Lock them in, with the score they are worth
    S-->>B: Realtime: look again
  end
  A->>S: Finished round
  B->>S: Finished round
  S->>D: Settle: result and both ratings, in one transaction
```

- **The database is the truth and Realtime is a doorbell.** Its messages say only "look again", so its channels need no
  protection. Browsers also ask on their own, every 1.5 seconds in a match, or every 5 when Realtime is connected. The
  same request is the heartbeat.
- **No scheduled job.** Whichever request first notices that a match is over settles it, under a row lock.
- **Answers are locked in as they arrive** and can be added to but not changed. Otherwise the live score would tell a
  player which guesses were right. Progress is checked against the clock too.
- **Disconnections.** A dropped connection costs nothing: play goes on and the round is sent when it returns. After 30
  seconds out of touch, an unfinished round is a forfeit. Reloading mid-match ends the round with the answers already
  locked in, because the puzzle has been seen.
- **Elo** uses K = 32. With three or four players it is the average over every pair. If everyone forfeits, nothing changes.
- **What this does not stop.** Two accounts in one pair of hands can trade public wins. Private rooms are unrated, and
  every match keeps its moves, but there is no detection of this yet.

## 5. Adaptive difficulty and Gemini

**Levels** come from one pure function, `suggestLevel`, used by the start screen, the result, the dashboard and the
analytics page. It looks at up to ten recent practice rounds. One outstanding round (92% of the level's maximum) or two
good ones running (72%) moves up, and two poor ones running (under 35%) move down. A score already combines accuracy
with completion time, so both count. It moves one level at most, and players can always choose for themselves.

**Gemini is never trusted, only checked.** Every feature has a built-in version that is shown first or instead.

| Feature | Built-in version | What Gemini adds | Checks before anyone sees it |
| --- | --- | --- | --- |
| Logic Detective cases | Seeded generator | Settings, names and clues, as data | The solver must find exactly one arrangement. No stated answer, spare clues removed, names limited to plain words. Our code writes every sentence and works out the answer |
| Why an answer was wrong | A sentence computed from the player's own choice | A second explanation, on request | Must name the right answer, use only figures it was given, and make no health claims. Labelled as Gemini's |
| Performance summary | Fixed sentences with real figures | A summary in its own words, on request | Same checks |
| What to play next | The difficulty rule | Which game, and why | Must be a game the player has played. The level still comes from the rule |

- **Nobody waits for puzzles.** Cases are written after a round has started and kept in `ai_puzzles`. A round uses up to
  two that the player hasn't seen and fills the rest from the generator. The cases are copied into the round, so grading
  never depends on the pool. Challenges never use them.
- **Cost is capped** by one daily budget for the whole site, plus limits per player. When it runs out, the built-in versions carry on.
- **Privacy.** Gemini receives puzzle text, or totals for each game. It never receives a name, email or id, and requests
  ask Google not to store them (`store: false`). Google's own terms still apply, and they differ between free and paid keys.
- **What the checks can't catch.** A Gemini explanation can be unclear, or give a weak reason for a right answer. That is
  why it always sits under the checked one, with a label.

## 6. Services and credentials

| Service | Needed from | Variables | Browser may see it |
| --- | --- | --- | --- |
| None | Phase 1 | `NEXT_PUBLIC_SITE_URL` (optional) | Yes |
| Supabase | Phase 2 | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_AUTH_GOOGLE` | Yes, limited by RLS |
| Supabase | Phase 2 | `SUPABASE_SECRET_KEY` | **No** |
| Google AI Studio | Phase 5 | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_DAILY_LIMIT` | **No** |
| Vercel | Deployment | Set the same variables in the project settings | |

## 7. Checklist

**Phase 1: foundation** (done)
- [x] Architecture, folder structure and schema design
- [x] Next.js project, strict TypeScript, linting
- [x] Design tokens, dark and light themes, UI primitives
- [x] Landing page with playable Memory Matrix and a daily Pattern IQ puzzle
- [x] Error, 404 and loading states
- [x] Unit, database and browser tests

**Phase 2: accounts and data** (code done)
- [x] Email and Google sign-in, password reset, session renewal, protected pages
- [x] Rate limits on every account form
- [x] Environment variable validation before dev, build and start
- [x] Dashboard on real data, with empty states for new players
- [x] Supabase project connected, tables created, one real sign-up
- [ ] Google sign-in set up (optional)

**Phase 3: games** (done)
- [x] Rounds API: start, submit, replay, score, plausibility checks
- [x] Full screens for all eight games, with eight levels, timers, instructions and restart
- [x] XP, daily streak and personal bests, saved in the same transaction as the score
- [x] Game library with search, skill and difficulty filters, and personal bests
- [x] Guest play without an account

**Phase 4: progress** (done)
- [x] Fourteen achievements, awarded by the server, each paid once
- [x] Daily and weekly challenges with one try, a shared puzzle and their own ranking
- [x] Leaderboards: all games or one, this week or all time, always showing the player's own place
- [x] Analytics by day, week and month
- [x] Profile with statistics, achievements and history. Settings for name, picture, privacy and account deletion

**Phase 5: adaptive difficulty and Gemini** (code done)
- [x] Level suggestions from recent rounds
- [x] Logic cases written by Gemini, proved by the solver, with the generator as fallback
- [x] Explanations of wrong answers, summaries and recommendations, built in and from Gemini
- [ ] Your Gemini key added, and `npm run test:gemini` passing

**Phase 6: multiplayer** (code done)
- [x] Public and private rooms, codes, links and invitations
- [x] Shared puzzles, countdown on one clock, live scores, results and history
- [x] Elo ratings with a leaderboard, settled in the database
- [x] Dropped connections, reloads, forfeits and abandoned rooms
- [x] Installable app with offline play, and phone layouts with a tab bar
- [ ] One match between two real players on the live site

**Phase 7: release** (code done)
- [x] Security review: content security policy, session cookies closed to scripts, private ratings hidden
- [x] Load test on Postgres, and faster all-time leaderboards
- [x] Page weight and paint times measured
- [x] Sitemap, robots rules and a link preview image
- [x] CI on GitHub, and database updates as part of each release
- [ ] An email service connected, and email confirmation turned back on
