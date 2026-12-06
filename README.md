# B2B Plan

Private training log for Slobodan Eric (50, 178 cm, Dubai). Eight weeks from Monday 30 November 2026 to the Burj2Burj half marathon on Sunday 24 January 2027, 06:30, Coca-Cola Arena at City Walk to Sunset Beach. Sub 2:30 batch, 3 hour cut-off, goal pace 6:50–6:55/km.

The phone UI is a client of `/api/v1`. A later SwiftUI or React Native app, and an Apple HealthKit sync, can use that same API. The browser never talks to SQLite.

## Run it

```bash
npm install
cp .env.example .env.local
# Put your own values in .env.local for APP_PASSCODE, IMPORT_API_KEY, and SESSION_SECRET.
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123). The passcode is whatever you set as `APP_PASSCODE` in `.env.local`. Production refuses to start if `APP_PASSCODE`, `IMPORT_API_KEY`, or `SESSION_SECRET` is missing. None of those three has a production default, and the passcode and import key have no default in development either.

`npm run dev` uses a SQLite file. The deployed app uses Cloudflare D1. [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md) is the path from a fresh clone, including `wrangler dev` against local D1. Production publishes go through `npm run deploy`, which backs up D1 first.

The database is created on first request at `data/training.db` (SQLite, WAL). It is seeded with:

- all 56 plan days
- the macro plates from the brief
- benchmarks (race, heart-rate caps, fuel rule)
- the opening body measure: 93.1 kg and 31% body fat on 1 December 2026

The Google Sheet export named in the original brief was not in this environment, so Garmin rows are not invented. Drop the real export on the import endpoint when you have it. `fixtures/sheet-export.sample.json` is the shape: a `ranges` array, each item a tab name plus CSV text, which is what a Sheets `read_range` export looks like.

```bash
npm test
npm run import -- fixtures/sheet-export.sample.json
```

## What’s on the phone

Bottom tabs, safe areas, light by default (dark from More):

| Screen | What it does |
| --- | --- |
| Today | The session, heart-rate target, dates-and-honey fuelling, plate vs food logged, readiness / HRV / sleep / resting HR, and Done / Swapped / Skipped |
| Plan | Eight weeks, countdown, edit a day or swap it with another date |
| Log | Run, gym, ride, or hike against the plan, plus the daily Garmin-style recovery row |
| Fuel | The day’s macro target and a meal log (time, foods, portions, kcal, protein, carbs, fat, confidence, note, photo) |
| Body | Weight, body fat, tape, resting HR, with the race-day aim drawn on the chart |
| Progress | Weekly km planned vs run, long-run build, weight, readiness, HRV, sleep, adherence |

Install on an iPhone: Safari → Share → Add to Home Screen. The manifest, apple touch icon, and `standalone` display are set. In a production build the service worker keeps the last plan, today, and benchmarks responses for offline use. The Today and Plan screens also keep a local copy, so a failed fetch still shows the saved plan.

## Deploy without losing data

Use `npm run deploy`, not `wrangler deploy` or `npm run cf:deploy` on their own. The safe script:

1. Exports a remote D1 backup to `/workspace/b2b-backups/<timestamp>/d1.sql` and writes row counts (meals, body/weigh-ins, plan days, checks, Lyfta workouts, and the other tables) plus the latest rows to `snapshot.json`.
2. Applies any pending D1 migrations.
3. Builds and deploys the Worker.
4. Reads D1 again and **fails the deploy step** if any previously existing row has vanished.

Backups include photos and integration tokens. Keep `/workspace/b2b-backups` off git and never paste a dump into chat. The Fuel tab also stores a local snapshot of saved meals (in `localStorage`, not the service-worker cache). After an update, if a meal the phone already saved is missing from the server, the app posts it back. The service worker only drops old `b2b-plan-*` caches on activation; it never clears that snapshot or any unsynced outbox. Deleted meals are copied to `food_log_archive` in D1 first.

## API

Everything under `/api/v1` except login and `/api/v1/health` requires either the session cookie or a key:

```http
Authorization: Bearer $IMPORT_API_KEY
```

`X-API-Key` is accepted too. Login returns the same session token a native client can store and send as a bearer:

```bash
curl -s -c /tmp/b2b.cj -H 'content-type: application/json' \
  -d '{"passcode":"<APP_PASSCODE>"}' \
  http://127.0.0.1:43123/api/v1/auth/login
```

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/auth/login` | `{ "passcode" }` → cookie + `{ token, expiresAt }` |
| POST | `/api/v1/auth/logout` | Clears the cookie |
| GET | `/api/v1/today?date=` | Session, plate, food, activities, recovery. Date defaults to Asia/Dubai today |
| GET | `/api/v1/plan` | All eight weeks |
| PATCH | `/api/v1/plan/:date` | Edit fields or `{ "status": "done" \| "swapped" \| "skipped" \| "planned" }` |
| POST | `/api/v1/plan/swap` | `{ "a": "2026-12-01", "b": "2026-12-03" }` |
| GET, POST | `/api/v1/activities` | List (`from`, `to`) and create |
| PATCH, DELETE | `/api/v1/activities/:id` | Edit or remove |
| PUT | `/api/v1/daily/:date` | Merge readiness, HRV, sleep, resting HR, acute load, weight, body fat, coach note |
| GET, POST | `/api/v1/food?date=` | Meals and totals vs the plan |
| PATCH, DELETE | `/api/v1/food/:id` | Edit or remove. JSON or multipart, optional photo |
| GET | `/api/v1/media/:id` | Meal photo. Cookie required, so it is not a public URL |
| GET, POST | `/api/v1/body` | Measures |
| PATCH, DELETE | `/api/v1/body/:id` | Edit or remove |
| GET | `/api/v1/progress` | Adherence, weekly km, trends |
| GET | `/api/v1/benchmarks` | Race, physiology, macros |
| POST | `/api/v1/import` | Sheet export, `{ dataset, csv }`, or a JSON bundle |
| GET | `/api/v1/export?dataset=plan&format=csv` | `plan`, `activities`, `daily`, `food`, `body`, or `all` (JSON) |

`docs/openapi.yaml` is the same contract in a form a Swift client can generate from.

### Pushing a day from a script

Send `externalKey` (a Garmin activity id is the right value). Sending it again updates that row instead of inserting a second one.

```bash
curl -s -H "Authorization: Bearer $IMPORT_API_KEY" \
  -H "content-type: application/json" \
  -d '{
    "activities": [{
      "date": "2026-12-01",
      "kind": "run",
      "name": "Easy run",
      "durationMin": 48.3,
      "distanceKm": 6.02,
      "pace": "8:02",
      "avgHr": 142,
      "trainingEffectAerobic": 3.1,
      "trainingLoad": 45,
      "externalKey": "garmin:123456"
    }],
    "daily": [{
      "date": "2026-12-01",
      "readiness": 72,
      "hrv": 41,
      "sleepHours": 7.2,
      "restingHr": 58,
      "acuteLoad": 120,
      "weightKg": 93.1,
      "bodyFatPct": 31,
      "adherence": "done",
      "coachNote": "Under 148 the whole way."
    }]
  }' \
  http://127.0.0.1:43123/api/v1/import
```

A sheet export uses the same URL:

```json
{ "ranges": [{ "sheet": "Daily Tracker", "csv": "Date,Activity,...\n2026-12-01,Easy run,..." }] }
```

Tabs named Plan, Daily Tracker (or Garmin / Log), Food Log, and Benchmarks are recognised. A Food Log tab uses Date, Time, Meal, Foods & portions, kcal, Protein, Carbs, Fat, Confidence, Note. The same meal (date + time + meal type) is updated on the next push, not inserted again. Headers are matched loosely (`Avg HR`, `Done vs plan`, `Body Fat`, `Pace` as `m:ss`).

CSV for one dataset:

```bash
npm run import -- ./activities.csv activities
```

Activity `kind` is `run`, `gym`, `ride`, `hike`, or `other`. Meal `mealType` is `breakfast`, `snack`, `lunch`, `dinner`, `pre-session`, `during`, or `post-session`. Confidence is `high`, `medium`, or `low`.

## The week

Sunday rest. Monday long run. Tuesday easy, threshold, or goal pace. Wednesday gym, chest and triceps plus a leg and core block. Thursday easy, threshold, or goal pace. Friday gym, back and biceps plus legs and core. Saturday easy ride. Sessions at 06:00. The two rehearsals, the shakeout, and the race start at 06:30. Race-week Monday is rest, not a long run; the race stays Sunday 24 January.

Easy heart rate stays under 148. Threshold reps are 165–169. Race pace is 6:50–6:55/km, held under 169 until the last 3 km.

| Day | kcal | carbs | protein |
| --- | --- | --- | --- |
| Rest | 2050 | 190 g | 160 g |
| Run or gym | 2300 | 240 g | 160 g |
| Ride | 2350 | 270 g | 160 g |
| Long run | 2600 | 340–360 g | 160 g |
| Carb load (22 and 23 Jan) | 3000 | 470–560 g | 140 g |

Fat fills whatever calories the carb and protein targets leave. Fuel on the run is dates and honey with salt. No gels.

The committed plan is `fixtures/sheet-export.json` (his Google Sheet). A new database imports it once: the edited eight weeks, plus 22–29 November as history. Long runs in that sheet are 10, 12, 10, 14, 16, 18, 12, then the race.

## Garmin sync

Sync Garmin on Today (and again on More) pulls on demand. There is no hourly job.

On Cloudflare each request is one day while the history from 22 November is still catching up. The phone calls again and shows how far it has got. The last call, and every later tap, refreshes yesterday and today: activities, sleep, HRV, readiness, resting heart rate, weight, and body fat. That stays inside the Workers Free limits of 50 subrequests and 50 D1 queries. The Worker refreshes a saved OAuth token with `fetch`. It cannot do the first sign-in. Run `scripts/garmin_login.py` on your machine and store the token in D1.

On Fly, the same button runs `scripts/garmin_fetch.py` once. That path can log in with the email and password, and it caches tokens on the volume.

Both paths store activities under `garmin:<activity id>`. A row already imported from the sheet for the same day and sport is updated in place, not copied. A full match marks the plan day done. A gym-and-run day with only one of those, or a run well short of the planned distance, is marked partial. Swapped and skipped days are left alone. If Garmin asks for MFA, rate-limits the login, or rejects the token, Today and More show the error. Approve the login at [sso.garmin.com](https://sso.garmin.com), then press Sync Garmin again.

## Deploy

Cloudflare Workers and D1 are the primary host. The commands, from a fresh clone through `wrangler deploy`, are in [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md). You run them on your machine after `wrangler login`. Nothing in this repo deploys for you.

Fly.io remains a secondary option. The container file and `fly.toml` are still here. SQLite on the Fly volume is that host's database. You need a Fly account; this repo cannot create one for you.

1. Install the CLI and sign in: <https://fly.io/docs/hands-on/install-flyctl/> then `fly auth login`.
2. From this directory, create the app (the name in `fly.toml` is `b2b-plan`; change it if that name is taken):

```bash
fly apps create b2b-plan
```

3. Create a 1 GB volume in Dubai. The database file lives here and survives deploys:

```bash
fly volume create b2b_data --size 1 --region dxb --app b2b-plan
```

4. Set the secrets. Use your own values. They are not in the image and not in git. The two Garmin values are what Sync Garmin logs in with. Leave them unset and the app still runs; the button reports that Garmin is not configured.

```bash
fly secrets set \
  APP_PASSCODE="…" \
  IMPORT_API_KEY="…" \
  SESSION_SECRET="…" \
  GARMIN_EMAIL="…" \
  GARMIN_PASSWORD="…" \
  --app b2b-plan
```

5. Deploy. The first boot creates `/data/training.db` and imports the sheet. OAuth tokens are written to `/data/garmin` on the volume the first time you press Sync Garmin. This is the Fly path. The Cloudflare path stores the token in D1 and syncs only when you press the button.

```bash
fly deploy
```

6. Open the URL Fly prints, `https://b2b-plan.fly.dev` unless you renamed the app. Sign in with `APP_PASSCODE`. Today has **Sync Garmin**, and More has the same button. Both show the last sync time and any error.

The machine stays running (`min_machines_running = 1`) so the phone is not waiting on a cold start. Sync itself runs only when you press the button. If Garmin asks for a verification code or blocks the login, the button shows that and stops. Approve the login at [sso.garmin.com](https://sso.garmin.com), then press Sync Garmin again.

Local Docker is the same container, still only on your machine until you publish it:

```bash
docker compose up --build
```

Point that at a host only if the host gives the container a persistent disk at `/data`.

## Tests

```bash
npm test
```

Vitest covers the macro maths, the 56-day plan (dates, Sunday rest, Monday long run, race morning, weekly kilometres), Dubai’s calendar date, adherence, the SQLite seed, food totals, swapping a day, and an idempotent sheet import.

## Native iOS, later

The split is already the one a native app wants:

1. **Contract.** `lib/types.ts` is the JSON the API returns. `docs/openapi.yaml` describes the routes. A Swift client generates models from that file, or a React Native client imports the types.
2. **Server stays the source of truth.** The iOS app does not get its own database of the plan. It signs in with `POST /api/v1/auth/login`, stores the bearer token in the Keychain, and calls the same paths. Replacing the passcode with Sign in with Apple is a change to `lib/auth.ts` only.
3. **HealthKit sync is another client of the import shape.** An iOS background task reads HealthKit and posts what the Garmin script already posts:

   | HealthKit | API |
   | --- | --- |
   | `HKWorkout` (running, cycling, walking, traditional strength) | `POST /api/v1/activities` with `externalKey` = the workout UUID |
   | `HKQuantityTypeIdentifierHeartRateVariabilitySDNN` | `PUT /api/v1/daily/:date` `hrv` |
   | `restingHeartRate` | `restingHr` |
   | `bodyMass`, `bodyFatPercentage` | `weightKg`, `bodyFatPct`, and `POST /api/v1/body` for tape measures the watch does not have |
   | `HKCategoryTypeIdentifierSleepAnalysis` | `sleepHours` |

4. **SwiftUI owns the screens, not the rules.** Pace targets, macro plates, and adherence live in `lib/macros.ts`, `lib/plan-data.ts`, and `lib/progress.ts`. If those rules move, the phone app should read `/api/v1/plan` and `/api/v1/progress` rather than copy them.
5. **Photos.** Meal photos are bytes in SQLite, served only to an authenticated client at `/api/v1/media/:id`. A native app uploads the same multipart body the Fuel screen uses.

Nothing in the UI imports the database. `app/api/v1` is the only door.
