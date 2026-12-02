# Deploy on Cloudflare

Cloudflare is the primary host. Fly.io (`fly.toml`, `Dockerfile`) still works as a secondary container deploy. You run every command below on your machine, with your own Cloudflare login. This repository does not log in or deploy for you.

The app is Next.js on Workers via `@opennextjs/cloudflare`, with D1 as the database and a Cron Trigger for Garmin.

## Free plan

Checked against Cloudflare's limits pages on 2 December 2026.

| Limit | Workers Free | What this app does |
| --- | --- | --- |
| Worker size | 64 MiB on Free and Paid (docs, 25 November 2026). The older cap was 3 MB compressed. | `wrangler deploy --dry-run` reports **5763.49 KiB uploaded, 1236.57 KiB gzip**. That is under both the current 64 MiB limit and the older 3 MB gzip figure. |
| CPU time | 10 ms per request and per cron. Waiting on `fetch` and D1 does not count. Paid can raise this to 30 seconds, up to 5 minutes. | The cron handler is the Garmin slice only, not a page render. A Next.js request can still land around 10–20 ms and return Error 1102 on Free. That is a platform cap, not something `wrangler.jsonc` can raise on Free. |
| Subrequests | 50 per invocation | One cron day is well under 50 Garmin calls. |
| D1 queries | 50 per invocation on Free | The cron syncs one day so the writes stay under 50. Loading the sheet is not done inside the Worker. |
| D1 storage | 500 MB per database, 10 databases, 5 GB per account | One person's plan, meals, and photos. A meal photo is capped at 1.5 MB in the app. |
| Requests | 100,000 per day | One user is far under this. |
| Cron triggers | 5 per account | This Worker uses one: `0 * * * *`. |

Secrets have no defaults in production. `APP_PASSCODE`, `IMPORT_API_KEY`, and `SESSION_SECRET` throw if they are unset when `NODE_ENV` is production. Set them with `wrangler secret put`. Do not put them in `wrangler.jsonc`.

## From a fresh clone

```bash
git clone https://origin.cursor.com/git/slobodan-eric/tmp-eb71187019d49995.git
cd tmp-eb71187019d49995
npm ci
npx wrangler login
npx wrangler d1 create b2b-plan
```

`d1 create` prints a `database_id`. Put that value in `wrangler.jsonc` on the `d1_databases[0].database_id` field, replacing `00000000-0000-0000-0000-000000000000`.

```bash
npx wrangler d1 migrations apply b2b-plan --remote
npx tsx scripts/build-seed-sql.ts > seed.sql
npx wrangler d1 execute b2b-plan --remote --file=seed.sql
npx wrangler secret put APP_PASSCODE
npx wrangler secret put IMPORT_API_KEY
npx wrangler secret put SESSION_SECRET
npx wrangler secret put GARMIN_EMAIL
npx wrangler secret put GARMIN_PASSWORD
```

Each `secret put` prompts for the value. Nothing is printed back and nothing is committed.

The sheet seed is the plan, the 22 November–1 December history, meals if the export has them, and the `sheet-export` marker. Re-running the file replaces rows with the same primary key. Delete `seed.sql` when you are done. It is gitignored.

### Garmin token

Workers can refresh a token and call `https://connectapi.garmin.com`. They cannot complete the first sign-in. Garmin's login sits behind a bot check that `garminconnect` gets past with curl_cffi, and Workers have no Python and no TLS impersonation. A Worker `fetch` of the SSO page is rejected.

Do this once, on your machine, then delete the files:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
GARMIN_EMAIL='your-email' GARMIN_PASSWORD='your-password' python3 scripts/garmin_login.py > /tmp/garmin-tokens.json
npx tsx scripts/garmin-token-sql.ts /tmp/garmin-tokens.json > /tmp/garmin-token.sql
npx wrangler d1 execute b2b-plan --remote --file=/tmp/garmin-token.sql
rm /tmp/garmin-tokens.json /tmp/garmin-token.sql
```

If Garmin asks for a code, the script exits with `"error": "mfa"`. Approve it at https://sso.garmin.com and run the script again. The SQL file contains the refresh token. Do not commit it.

After that, the hourly cron (`0 * * * *`) refreshes the token into the `garmin_tokens` table and pulls one day of activities, sleep, HRV, readiness, resting heart rate, weight, and body fat. It starts at 22 November 2026 and walks forward one day per hour. Once it reaches today, even UTC hours refresh today and odd hours refresh yesterday. Sync now on More runs the same one-day step.

What does not work on Workers: password login, MFA prompts, and `scripts/garmin_fetch.py`. Those stay on the Fly container, which still has Python.

### Deploy

```bash
npm run cf:build
npx wrangler deploy
```

`cf:build` runs `opennextjs-cloudflare build` with `.env.local` moved aside, so local secrets are not compiled into the Worker. Production reads only the values from `wrangler secret put`. `wrangler deploy` publishes the Worker, the static assets, the D1 binding, and the cron. Wrangler prints the `*.workers.dev` URL.

## Local D1

`npm run dev` is still Next.js with a SQLite file at `data/training.db`. That is the fast UI loop and what `npm test` uses.

The Workers path, including local D1 (miniflare), is:

```bash
cp .dev.vars.example .dev.vars
# Fill the five values. .dev.vars is gitignored.
npx wrangler d1 migrations apply b2b-plan --local
npx tsx scripts/build-seed-sql.ts > seed.sql
npx wrangler d1 execute b2b-plan --local --file=seed.sql
npm run cf:preview
```

`cf:preview` builds, then runs `wrangler dev` on port 43123. Open http://127.0.0.1:43123. To fire the cron locally:

```bash
curl "http://127.0.0.1:43123/cdn-cgi/handler/scheduled?cron=0+*+*+*+*"
```

Use the same `database_id` you put in `wrangler.jsonc` before the local migrate. Changing the id later points local miniflare at a different database.

## What stayed

`fly.toml` and the Dockerfile are unchanged in purpose. The file is marked secondary. Fly still expects `DATABASE_PATH=/data/training.db`, the volume, and `fly secrets set` for the same five names. On Fly the hourly job is inside the container, so the machine stays running. On Cloudflare the cron starts the Worker, so it does not need an always-on machine.
