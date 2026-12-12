# Псалтика (Psaltika)

A practice tool for Eastern Orthodox (Byzantine) church chant. It shows an exercise in
neumes, listens to you sing, and tells you exactly which note was wrong, by how much, and
in which octave you were. A wrong line is repeated until it is clean.

The interface is in Bulgarian. Everything runs in the browser: no account, no server,
the microphone signal never leaves the device.

## What it does

| Tab | Purpose |
| --- | --- |
| **Упражнение** | 22 built-in exercises (plus your own). Three ways to sing them: **lesson with corrections** (line by line; a line must be clean twice in a row before the next one, then the whole exercise), **in time** (whole exercise with the metronome), **note by note** (no time; hold each note until it turns green). A recording can be uploaded and scored too. |
| **Стълбица** | Drills for knowing Ни–Ни′ cold: long tones (drift and wobble), the scale with and without a guide, octave awareness (lower/upper Ни), skips, random notes, a drill built from your weakest notes, and a low-voice drill that each time aims one note below your record. After a drill, "hear the difference" plays how you landed on the worst notes, then the right pitch. Keeps per-note statistics of where the voice *first lands*. |
| **Глас** | A tuner that names the note **and its octave**, a 12-second range measurement that proposes where Ни should be for your voice, and a daily practice plan for voice and ear. |
| **Слух** | Ear games without singing: *higher or lower* (an adaptive staircase that measures the smallest difference you hear) and *which note* (Ни, then a note to name). |
| **Тактуване** | Tap trainer for the beat, with and without the metronome. |
| **Знаци** | Reference of the neumes with sound examples. |
| **Настройки** | Base pitch, scale (diatonic, soft and hard chromatic, enharmonic, or own steps in moria), tolerances, lesson strictness, own exercises. |

Scale: 72 moria per octave, diatonic steps 12‑10‑8‑12‑12‑10‑8 by default; the other scales
of the Patriarchal Commission (1881) are presets, written from Ни: soft chromatic
8‑14‑8‑12‑8‑14‑8, hard chromatic 4‑6‑20‑4‑12‑6‑20, enharmonic 12‑12‑6‑12‑12‑6‑12. The default
tolerance is 17 cents (one moria).

Every finished run (exercise, drill, ear game) gives 0–100 points and up to three stars
(50 / 75 / 90). Points add up to levels; the best result per exercise, the day streak and the
lowest note reached are kept in the browser (`src/core/game.ts`).

## How the voice is tracked

`src/core/pitch/engine.ts`, running in an AudioWorklet (`src/audio/worklet.ts`):

1. High-pass at 45 Hz, low-pass, decimation to about 16 kHz.
2. YIN difference function (CMNDF) on a window that adapts to the lowest note expected.
3. Instead of taking one answer per frame, every plausible dip becomes a **candidate**
   with a probability (as in pYIN), including "no voice".
4. A short **Viterbi** pass over the last 50 ms picks the smoothest path. This is what
   removes octave jumps, which were the main error of the old version.
5. The chosen period is refined on the full-rate signal with parabolic interpolation,
   which gives sub-cent resolution on steady tones.
6. An optional prior for the singer's range (from the Глас tab and the exercise) settles
   the remaining ambiguous cases.

Two outputs: `live` (no look-ahead, for the needle) and `settled` (50 ms later, used for
scoring). Frames are stamped on the timeline of what the singer was *hearing*
(output + input latency removed), so timing is judged fairly.

Measured with `npm run bench` on a synthetic voice with known pitch (vowels, vibrato,
noise, hum, breathy and creaky phonation, 16–48 kHz):

| | new engine | previous version |
| --- | --- | --- |
| median error | 0.1–0.6 cents | ≈1.3 cents (16 cents with vibrato) |
| octave / gross errors | 0 % on all standard cases | up to 7.8 % |
| false "voice" in silence/noise | 0 % | up to 21 % |
| CPU | 1–3 % of real time | |

These numbers are from synthetic audio only. Strongly creaky voice (every second cycle
much weaker) can still be read an octave low; that is a known limit of the method.

Background reading: YIN (de Cheveigné & Kawahara 2002), pYIN (Mauch & Dixon 2014),
McLeod's MPM, CREPE and SPICE (neural trackers; more robust in noise but with roughly
20-cent bins and far heavier, which is the wrong trade for microtonal steps of 8 moria).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (pitch accuracy, notation, scoring, lesson logic)
npm run bench      # pitch tracker benchmark against the previous implementation
npm run build && npm run e2e   # browser tests with a robot singer
```

The browser tests (`e2e/`) replace the microphone with a synthetic singer that follows
whatever the app asks for, and can be told to sing flat, an octave low, or not at all.
Screenshots land in `e2e/out/`. Locally you need `npx playwright install chromium` once.

The microphone only works on `https://` or `localhost`.

### Layout

```
src/core/        no DOM: scale, notation parser, exercises, pitch engine, scoring,
                 phrases, lesson logic (coach), voice range, points (game), ear games
src/audio/       AudioWorklet, microphone, synth (guide voice, ison, metronome)
src/ui/          one module per tab
tools/           synthetic voice, old tracker (baseline), benchmark
tests/           vitest
e2e/             Playwright script + robot singer
infra/           CloudFormation template and publish scripts
docs/legacy-psaltika.html   the single-file version this project grew from
```

## Hosting on AWS (S3 + CloudFront)

`infra/psaltika.yml` creates a private S3 bucket, a CloudFront distribution in front of
it (Origin Access Control, HTTPS, security headers that keep the microphone allowed) and
an IAM role that GitHub Actions in this repository can assume through OIDC. No access
keys are stored anywhere.

1. With the AWS CLI logged in to your account:

   ```bash
   infra/create-stack.sh psaltika
   ```

   If the account already has the GitHub OIDC provider, add `CreateGitHubOidcProvider=false`.
   For your own domain add `DomainName=… CertificateArn=…` (certificate in us-east-1).

2. Copy the four outputs into the repository's **Settings → Secrets and variables →
   Actions → Variables**: `AWS_DEPLOY_ROLE_ARN`, `S3_BUCKET`,
   `CLOUDFRONT_DISTRIBUTION_ID`, and `AWS_REGION` (the region of the stack).

3. Every push to `main` now builds, tests and publishes (`.github/workflows/deploy.yml`).
   To publish by hand: `npm run build && infra/publish.sh <bucket> <distribution-id>`.

   A release needs no hard reload. `index.html` is revalidated on every visit, each
   publish clears the whole CloudFront cache (`/*`) and waits for that to finish, and the
   files of earlier releases stay for 30 days so that an open tab keeps working. A page
   that is already open checks for a new release: it reloads when you come back to the
   tab, or shows an «Обнови» button if you are using it.

The stack `psaltika` is deployed in `eu-central-1` and serves the app at
<https://d1upmu6t905jws.cloudfront.net>. The browser tests can be pointed at it:

```bash
E2E_URL=https://d1upmu6t905jws.cloudfront.net npm run e2e
```

### Signing in to AWS without stored keys

No AWS keys are kept in the repository, in GitHub or in the cloud environment. For work
from a machine without a browser (a Claude cloud session, a remote shell), the AWS CLI
(2.32 or newer) signs in with a link:

```bash
aws login --remote --profile psaltika --region eu-central-1
```

It prints a URL. Open it, sign in to the AWS console, and paste the authorization code
it shows back into the CLI. The credentials are temporary. Then:

```bash
export AWS_PROFILE=psaltika AWS_REGION=eu-central-1
```

and `infra/create-stack.sh` / `infra/publish.sh` work as above. IAM users need the
`SignInLocalDevelopmentAccess` policy; administrator roles already have it.

## Credits

Neumes are drawn with the Neanes font (Neanes project, GPL-3.0). Manrope (OFL).
