# AI Insights (archived)

AI Insights read a signed-in user's Pomodoro history and returned a structured coaching note: a summary, patterns with confidence, template recommendations, warnings, and next steps. The UI lived under the sparkles tab. Generation was asynchronous: the API enqueued a job, a Celery worker called OpenAI, and the browser polled until the row was completed or failed.

The working tree this feature shipped in is tagged [`ai-insights-archive`](https://github.com/HenryTPark/pomodoro-plus/tree/ai-insights-archive) (`7c4bbfc`). Check that tag out to run it again.

The feature is being retired because the always-on pieces cost more than a portfolio app with little traffic can justify: a paid Render worker, Redis, and OpenAI usage. The timer, Google sign-in, and sync do not need any of that. The target shape is a Render free web service, Neon free Postgres, and Vercel Hobby.

## What the user saw

Insights required a Google session and at least 10 completed focus sessions in the selected range (`7d`, `30d`, or `All`). Otherwise the page explained why generation was locked.

There is no separate list of past insights. Each range keeps the latest completed result. The History screen is the session log those stats are computed from.

| State | Dark | Light |
| --- | --- | --- |
| Signed out | [signed out](insights-signed-out-dark.png) | [signed out](insights-signed-out-light.png) |
| Fewer than 10 focus sessions | [need more](insights-need-more-sessions-dark.png) | [need more](insights-need-more-sessions-light.png) |
| Loading the latest result | [loading](insights-loading-dark.png) | [loading](insights-loading-light.png) |
| Enough data, nothing generated yet | [empty](insights-empty-dark.png) | [empty](insights-empty-light.png) |
| Generating | [generating](insights-generating-dark.png) | [generating](insights-generating-light.png) |
| Generated insight | [result](insights-result-dark.png) | [result](insights-result-light.png) |
| Session history the stats come from | [history](history-dark.png) | [history](history-light.png) |

Demo recording (about 33 seconds): [ai-insights-demo.webm](ai-insights-demo.webm). The GIF in the main README is [ai-insights-demo.gif](ai-insights-demo.gif).

The recording shows a one-minute focus session completed while signed out, that session in History, the sign-in gate, then the same account after a local session is established, the synced history, Generate, the skeleton, and the finished write-up. Google's account chooser is not in the recording: this environment cannot complete an interactive Google login. Sign-in in the video is a Django session for a seeded local user. The product path is still `POST /api/auth/google/`.

The insight text was produced by the real Django view, Celery task, and OpenAI Python client. The HTTP response came from a local stand-in of the Responses API (`scripts/openai_mock.py`), because this environment had no `OPENAI_API_KEY` and the OpenAI, Render, Vercel, and Neon dashboards were left untouched. The numbers in the write-up are the stats payload for the seeded sessions, not a canned screenshot.

`scripts/seed_demo.py`, `scripts/capture.mjs`, and `scripts/redis.cjs` are the local harness for that capture. They are not part of the app.

## Architecture

```
Next.js Insights page
  POST /api/insights/          enqueue
  GET  /api/insights/{id}/     poll
  GET  /api/insights/latest/   last completed row for a range
        │
        ▼
Django (insights app)
  validate range, min data, daily quota
  build deterministic stats, hash them
  insert InsightRequest (Postgres)
  celery.send generate_insight
        │
        ▼
Redis (broker and result backend)
        │
        ▼
Celery worker
  claim row → OpenAI Responses API (json_schema, store=false)
  write result, tokens, or error_code back to Postgres
        │
        ▼
Browser poll sees completed or failed and renders it
```

Postgres is the source of truth. Redis only holds the queue. If a `queued` or `processing` row is still open after five minutes, the next poll marks it failed (`request_timeout`) so a lost broker message does not spin forever.

### API

All insight routes require a session cookie.

| Method | Path | Behavior |
| --- | --- | --- |
| `POST` | `/api/insights/` | Body `{ "range": "7d" \| "30d" \| "all" }`. Returns `202` with the row. |
| `GET` | `/api/insights/{id}/` | Status and result. Also reaps stale jobs. |
| `GET` | `/api/insights/latest/?range=` | Newest completed row for that range, or `404`. |

`POST` refuses the call with `409 keep_tracking` below 10 completed focus sessions in range, and `429 daily_quota_exceeded` past `AI_INSIGHTS_DAILY_LIMIT` (default 5 per user per local day). An in-flight row for that user is returned as-is instead of starting a second job. A completed row with the same stats hash is returned instead of calling OpenAI again.

### Worker

`insights.tasks.generate_insight` claims the row, calls `insights.openai_client.generate_insight`, and stores a validated `InsightResult`. The client uses the Responses API with a strict JSON schema (`pomodoro_insight`), `gpt-4o-mini` by default, `store=false`, a 60-second HTTP timeout, and a 100/120-second Celery soft/hard limit. Rate limit, timeout, and connection errors retry up to 3 times with backoff. A bad JSON payload fails the row as `openai_invalid_response` and does not retry.

Stats are built in `insights.analytics` from `SessionEvent` rows: counts, completion rate, template and tag breakdowns, planned-vs-actual, abandonment by hour and weekday in the user's timezone, pauses, extensions, and streaks. Template labels and tags are treated as untrusted text in the system prompt.

### How the UI gets the result

`useInsight` polls `GET /api/insights/{id}/` immediately, then with backoff from 2 seconds up to 10 seconds, for at most 90 attempts. While the status is `queued` or `processing`, the page shows a skeleton. `completed` renders the result. `failed` maps `error_code` to a short message. Opening the tab loads `GET /api/insights/latest/` for the selected range.

The 10-session gate on the page counts local history. The API counts `SessionEvent` rows. After sign-in, sync pulls server sessions into that local store.

## Design choices

- **Async worker, not a request-thread OpenAI call.** A generation can take tens of seconds. The web process only inserts a row and enqueues. The UI polls. Cost: a second process and a broker.
- **Postgres for the job, Redis for the queue.** Render's free Key Value instance can drop data. The row survives, and the poll reaper fails anything stuck past five minutes.
- **Stats hash dedupe.** The same history does not get a second paid completion. Changing the underlying sessions changes the hash and allows a new run.
- **Daily cap.** `AI_INSIGHTS_DAILY_LIMIT` bounds spend per user.
- **Strict schema.** The model must return the `pomodoro_insight` object. Pydantic rejects anything else instead of rendering free-form text.
- **Prompt treats tags as data.** Labels and tags are user-typed and are not instructions.
- **No insight history UI.** One latest completed result per range. Simpler, and the dedupe constraint matches that.

## Why retire it

A portfolio timer does not have the traffic to pay for an always-on worker plus model calls. Render's free web service sleeps when idle, which is fine for occasional sync and a bad fit for a queue consumer. Neon free still covers Postgres. Vercel Hobby still covers the Next.js app. Dropping the worker, Redis, and the OpenAI key removes the paid surface. Login and the timer stay.

Insight tables are left in place on purpose. Nothing here drops them. A later migration can remove them after this archive is enough.

## Restore

```bash
git fetch origin tag ai-insights-archive
git checkout ai-insights-archive
```

Operator setup for that revision is in `backend/README.md` on the tag (OpenAI billing, local Redis, Celery, Render Key Value, and the worker).
