# Psaltika: project notes

Practice tool for Byzantine (Eastern Orthodox) chant, Bulgarian UI. Static web app:
Vite + TypeScript (strict), no framework, no backend.

## Goals set by the owner
- Teach a beginner not to miss notes: Ни to Ни′ must be perfect, and the singer must
  always know which octave they are in.
- Corrections: wrong lines are repeated until clean.
- Pitch detection must be accurate and fast; the app should advise where Ни belongs for
  the singer's voice.
- Hosting: AWS, S3 + CloudFront, owner's own account. Repository is private.
- Owner's own measured weaknesses: long notes sag (about 50 cents, goal under 15),
  wobble about 30 cents, Ву and Зо most often wrong. Low male voice, Ни ≈ C♯3.

## Commands
- `npm run typecheck`, `npm test`, `npm run bench`
- `npm run build && npm run e2e` (browser tests; `npm run e2e -- <scenario>` for one)

## Merging and publishing
- Standing instruction from the owner: Claude merges its own pull requests without asking.
  Open the PR, wait until CI is green on the current head and there is no merge conflict,
  mark it ready for review if it is a draft, then merge it into `main` (merge commit).
- A push to `main` publishes the site: the Deploy workflow builds and uploads to S3 +
  CloudFront. After merging, check that the Deploy run for the merge commit succeeded and
  tell the owner; if it fails, fix it in a new PR.
- Do not merge when CI is red, when a reviewer asked for changes, or when the owner said
  to wait for that PR.

## Domain
- Degrees: Ни Па Ву Га Ди Ке Зо; degree 0 = Ни, 7 = Ни′, −1 = Зо below. 72 moria per
  octave; cents = moria × 1200 / 72. Default tolerance 17 cents = 1 moria.
- Exercises are written in a small sign DSL (`src/core/notation.ts`); `tests/notation.test.ts`
  checks the parser against the legacy implementation in `docs/legacy-psaltika.html`.
  Do not edit the legacy file.

## Conventions
- `src/core` has no DOM access and is what the unit tests cover. UI modules are thin.
- UI text is Bulgarian, informal singular ("пееш", "дръж"). Code and comments in English.
- Pitch engine changes must keep `npm run bench` at 0 % octave errors on the standard
  cases; add a case to `tools/bench-pitch.ts` for any new failure found with a real voice.
- `infra/headers.json` and the headers in `infra/psaltika.yml` must stay identical
  (tested); `vite preview` serves the same headers so e2e runs under the production CSP.
- `window.psaltika.state()` exists for the e2e robot; keep it working when changing takes.
- Work in progress survives a closed laptop or a reload: lessons, loops, note-by-note runs
  (`resume` in localStorage, one entry per exercise and mode) and ladder drills (`ladrun`, one per
  drill) are saved after every take or note and offered with a red "▶ Продължи" button; the idle
  screen shows the paused run, and the last results (`lastres`, `ladres`) come back after a reload.
  Only finishing, or "↺ Отначало" on that same run, erases it; stopping never does (`e2e resume`,
  `e2e resume-steps`, `e2e resume-view`). A new long-running activity should do the same.
- Sung takes (pitch frames + scores) are kept in IndexedDB, last 80 (`src/ui/takes.ts`).
  The export format `psaltika-takes` is defined in `src/core/analysis.ts`; owners keep
  exported files, so `fromJSON` must keep reading older versions.
- `mic.start()` resolves `false` when it was overtaken (stopped, started again, tab left while
  the permission prompt was open): callers return quietly. Every tab guards its start button
  while the microphone opens; `e2e races` checks that no microphone stays on.
- Note-by-note judging (ladder, "Нота по нота") lives in `src/core/step.ts` and runs on the
  mic's settled frames, timed by their own timestamps, never by `now()` or a fixed frame step.
  It must keep listening across notes (singers sing legato); `tests/step.test.ts` drives it in a
  closed loop through the real pitch engine.
- Phones: starting a lesson or a ladder drill opens a full-screen view (`src/ui/focus.ts`, body class
  `focus`; setting `focus`: auto = phones only, always, never). It hides everything but the note,
  needle, neumes and main buttons, keeps the screen awake, and closes when singing ends (`e2e focus`).
  A new long-running activity should open it too.
- Code that runs every animation frame writes the DOM only through `setText`/`setHtml` and
  reads sizes only through `boxSize`/`fit` (cached), never `clientWidth` directly.

## Usage data
- CloudFront access logs: stack output `LogBucketName`, prefix `cf/`, kept 90 days.
- Anonymous usage events: `src/ui/telemetry.ts` (+ `src/core/telemetry.ts`) send batches to
  `/api/events`; CloudFront routes `/api/*` to the Lambda `infra/events.cjs`, which writes to
  DynamoDB (`EventsTableName`, TTL 180 days). The Lambda code is inlined in `infra/psaltika.yml`
  (≤ 4096 chars; `tests/infra.test.ts` keeps both identical). Read it with
  `AWS_PROFILE=psaltika npm run usage -- <days>`.
- Bot guard instead of a captcha: secret origin header from CloudFront, a signed key that must be
  ≥ 3 s old, same-origin + bot user-agent checks, per device / per IP / total daily caps
  (`MaxEventsPerDay`). Off on http, in automated browsers and when the singer turns off
  „Анонимна статистика“ in the settings. Never send names, recordings or IP addresses.
- New features that matter for teaching should `track()` an event with their outcome.
- Stack updates are done by hand (the deploy role only publishes files); pass `AlertEmail`
  for the budget alarm, never write it into the repository.

## AWS access from a cloud session
- Hosting: CloudFormation stack `psaltika` in `eu-central-1` (template `infra/psaltika.yml`).
  Bucket name and distribution id are stack outputs: read them with
  `aws cloudformation describe-stacks --stack-name psaltika`; do not write them into the repo.
  The account's GitHub OIDC provider already exists (`CreateGitHubOidcProvider=false`).
- The deploy role trusts GitHub's subject with immutable ids:
  `repo:OWNER@OWNER_ID/NAME@REPO_ID:ref:refs/heads/main` (template parameters
  `GitHubOwnerId`, `GitHubRepoId`). The name-only form is refused with "Not authorized to
  perform sts:AssumeRoleWithWebIdentity"; CloudTrail shows the subject that was sent.
- No keys are stored. The owner signs in through a link:
  1. Install AWS CLI v2 if missing (zip from `awscli.amazonaws.com`).
  2. The environment sets placeholder `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`; they
     override profiles, so run every aws command with them unset and `AWS_PROFILE=psaltika`.
  3. Start `aws login --remote --profile psaltika --region eu-central-1` in the background
     with stdin from a FIFO (`tail -f fifo | aws login …`), give the owner the printed URL,
     and write the code they paste back into the FIFO.
  4. Network: `eu-central-1.signin.aws.amazon.com` and the site's `*.cloudfront.net` host
     must be on the environment's allowed hosts (AWS APIs on `*.amazonaws.com` already are).
- Publish by hand: `npm run build && infra/publish.sh <bucket> <distribution-id>`; then check
  with `E2E_URL=https://<site> npm run e2e`.
- GitHub Actions variables cannot be set from a cloud session; the owner sets them.

## Known limits
- Accuracy numbers come from a synthetic voice; no real recordings in the repo yet.
- Strongly creaky voice can be tracked an octave low.
- Only Chromium is covered by e2e. Safari and Firefox are untested.
