# Plan: a read-only digest service for the home hub

Status: **proposed, not built.** Written 30 Dec 2026.

## Goal

The home hub is a Raspberry Pi app on the home network (the `homeaudit` project). Every morning at 07:30 it already reads AI headlines aloud on the Google speaker or the TV. This plan adds a second part to that briefing: the links you saved to CorePragya yesterday, each read out as a title and a two-line summary.

- **Payoff:** a link you save from anywhere is summarised by CorePragya and heard the next morning, so it doesn't sit unread in WhatsApp.
- **How it's measured:** links saved per week, and how many of them were in a briefing.
- **Gate:** build Phase 1 only if Phase 2 exists, or if a one-week test of pasting every link into CorePragya by hand shows enough links worth hearing. Without saved links, the service has nothing to deliver.

Out of scope: the hub never saves, edits or deletes anything in CorePragya, and it never uses the AI chat or search. CorePragya never connects to the hub. The hub only calls out to CorePragya, so the hub stays home-only.

## What the code does today (as of commit 3f3c4f3)

- **Sign-in:** every API route expects a Supabase user access token (`Authorization: Bearer <access_token>`, checked with `supabaseAdmin.auth.getUser`). For example, see `app/api/process-url/route.ts` and `app/api/bookmark/route.ts`. These tokens last about an hour and are refreshed by the browser. A device can't use them without holding the full account login.
- **Database access:** the routes use the **service-role key**, which bypasses row-level security. Each route has to filter by `user_id` itself. The `knowledgebase` policies (`migrations/create_knowledgebase_table.sql`) protect only browser-side queries.
- **Rate limits:** `middleware.ts` puts every caller it can't identify into a single `anonymous` bucket (30 requests a minute in `lib/rate-limiting.ts`, kept in memory per Edge instance). A new kind of key would land in that shared bucket unless the middleware learns about it.
- **What a saved item holds:** the `knowledgebase` table has `id, user_id, source_type, source_ref (the URL), title, raw_text, summary_text (≤ 250 words), summary_json {key_points, main_ideas, insights}, category, is_bookmarked, origin_feature, created_at, updated_at`. Everything the briefing needs is already there. `raw_text` is large and must never be sent to the hub.
- **Android:** there is no web app manifest and no share target, so links can't be shared straight from WhatsApp.

## Design

### 1. Device keys

Add a new migration, `migrations/add_device_keys.sql`:

```sql
CREATE TABLE IF NOT EXISTS device_keys (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL,
  name         TEXT NOT NULL,                       -- "Home hub"
  prefix       TEXT NOT NULL,                       -- first 12 characters, shown in the list
  key_hash     TEXT NOT NULL UNIQUE,                -- SHA-256 hex of the full key
  scopes       TEXT[] NOT NULL DEFAULT '{digest:read}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS device_keys_user_idx ON device_keys (user_id);
ALTER TABLE device_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY device_keys_select_own ON device_keys FOR SELECT USING (auth.uid() = user_id);
-- No browser insert, update or delete: those happen only in the server routes below.
```

- **Key format:** `cp_live_` followed by 32 random bytes in base64url. The key is shown **once** when it's created, and only its SHA-256 hash is stored. The key is long and random, so a plain SHA-256 is enough; a slow password hash isn't needed.
- **Scopes:** only `digest:read` for now. `items:read` is reserved for a possible future "open the full summary" call.

Add a key helper, `lib/auth/deviceKey.ts`:

- `authenticateDeviceKey(req, scope)` returns `{ userId, keyId } | null`. It hashes the bearer key, looks it up by hash, and rejects the key if it's revoked or lacks the scope. It updates `last_used_at` at most once an hour.
- Routes that accept device keys must call this helper, and **only** this helper. They must not fall back to `getUser`.

Add routes to manage keys. These use the normal browser session token, like the existing routes:

| Route | Does |
|---|---|
| `POST /api/device-keys` `{ name }` | Creates a key and returns `{ id, name, prefix, key }`. This is the only time `key` is ever returned. |
| `GET /api/device-keys` | Lists the user's keys: name, prefix, created, last used, revoked. Never includes the hash. |
| `DELETE /api/device-keys/[id]` | Revokes a key by setting `revoked_at`. Takes effect at once. |

### 2. The digest route

`GET /api/v1/digest?since=<ISO time>&limit=<n>`, called with `Authorization: Bearer cp_live_…`. It needs scope `digest:read`.

- **Which items:** the key owner's items (`.eq('user_id', userId)` every time) with `created_at > since`.
  - Included by default: `source_type in ('url','pdf','note','manual')`.
  - Excluded: RSS entries (feed ingestion would flood the briefing) and items made by CorePragya's own features (`origin_feature is not null`).
  - `types=` can widen the set later.
- **Limits:** `since` is required and is clamped to at most 7 days back. `limit` defaults to 10, with a maximum of 25. Items are sorted newest first.
- **Response:** short fields only. Never `raw_text`, embeddings or email bodies.

```json
{
  "generated_at": "2026-12-31T06:30:02+05:30",
  "items": [
    {
      "id": "6f1c…",
      "title": "…",
      "url": "https://…",
      "category": "Technology",
      "summary": "First two sentences of summary_text, at most 300 characters.",
      "key_points": ["…", "…", "…"],
      "saved_at": "2026-12-30T18:12:44+05:30",
      "bookmarked": false
    }
  ]
}
```

- **Caching:** send an `ETag` made from the item ids and their `updated_at`. Answer `304 Not Modified` when `If-None-Match` matches. Also send `Cache-Control: private, no-store`.
- **Errors:**
  - `401` for a missing, unknown or revoked key.
  - `403` for a key without the scope.
  - `400` for a bad `since`.
  - `429` when rate-limited.
  - All errors return a JSON `{ error }` with a plain message.
- The `/v1/` prefix lets the shape change later without breaking the hub.

### 3. Middleware

In `middleware.ts`, when the bearer value starts with `cp_`:

- Don't call `supabaseAdmin.auth.getUser`. It would fail and cost a Supabase call on every request.
- Put the caller in the bucket `device:<prefix>` instead of `anonymous`, with a limit of 12 requests an hour for `/api/v1/*`.
- Skip `checkUserQuota`, because the digest makes no AI calls.

The limiter is in memory and per instance, so it's a guard, not an exact limit. That's enough for one hub calling a few times a day.

### 4. Settings page: connected devices

- **Page:** a new page, `app/settings/devices/page.tsx`, linked from the sidebar.
  - It has a name field and a **Create key** button.
  - The new key is shown once, with a Copy button and the note "You won't see this again."
  - A list shows each key: name, prefix, created, last used, and a **Revoke** button.
- **Hub side:** the hub pastes the key into its own Settings. It stores the key in its secrets store and never sends it to a browser.

### 5. Share to CorePragya (Android)

This is what fills the digest.

- **Manifest:** add `app/manifest.ts` (a Next.js metadata route) with `name`, `start_url: "/dashboard"`, `display: "standalone"`, icons (192 and 512 px, which need adding to `public/`), and:
  ```json
  "share_target": { "action": "/share", "method": "GET",
                    "params": { "title": "title", "text": "text", "url": "url" } }
  ```
- **Share page:** add `app/share/page.tsx`.
  - It takes `url`, or else the first `http(s)://` link found in `text`, because WhatsApp puts the link inside the text.
  - If the user isn't signed in, it sends them to `/login` and returns to `/share` afterwards.
  - It calls the existing `POST /api/process-url` with the session token, the same way `app/knowledge-base/page.tsx` does.
  - It shows "Saved: <title> (<category>)" or the error, with a button back to the knowledge base.
- **Install:** the site must be installed with Chrome's "Add to Home screen" before it appears in Android's Share menu. Check Chrome's current install rules, and add a minimal service worker if they still need one.

### 6. Optional later: the briefing as audio

`GET /api/v1/digest/audio?date=<YYYY-MM-DD>` would return one MP3 of the day's digest, read in a natural voice. The `openai` SDK is already a dependency.

- Cache the MP3 per user per day in Supabase Storage.
- Accept text only from the digest itself, never from the caller.
- Check the current text-to-speech price before building. At about 1,000 characters a day it should be small.
- This would replace the hub's own robotic voice for the briefing.

## What the hub does (in the homeaudit repository, for reference)

- At 06:30, it calls the digest with `since` set to the time of the last briefing, with a 20-second limit. It sends `If-None-Match` when it has an earlier answer.
- At 07:30, after the headlines, it says "You saved 3 things yesterday", then each title and its summary. The TV and the AI today page show the key points and the link.
- It remembers on its own side which items it has already said, so nothing is said twice. Anything older than 7 days drops out.
- If the digest fails, the hub shows it like any other source, for example "CorePragya: key refused (401)". The headlines still play.
- The briefing says the summaries are AI-written. The hub's own AI headlines are only titles as their sources wrote them.

## Phases and checks

| Phase | Builds | Done when |
|---|---|---|
| 1 | Device keys, the digest route, the middleware change, the settings page (sections 1–4) | All the tests below pass; `curl` with a new key returns your last item; a revoked key gets `401` at once |
| 2 | Share to CorePragya (section 5) | Sharing a link from a WhatsApp message on Android saves it with a summary and category |
| 3 | One-time import of a WhatsApp "export chat" `.txt`: extract the links, skip ones already saved (`source_ref`), and save the rest no faster than the 10-a-minute `process-url` limit | The backlog of self-sent links is saved without errors or duplicates |
| 4 | Audio (section 6), only if the hub's voice is still a problem | The MP3 plays clearly on the Google speaker |

Tests for Phase 1 (vitest, in `__tests__/`):

- `authenticateDeviceKey`:
  - rejects an unknown key, a revoked key and a key without the scope
  - accepts a valid key
  - never queries by the raw key
- Digest route:
  - returns only the key owner's rows when another user has newer rows
  - never includes `raw_text`
  - clamps `since` to 7 days
  - caps `limit` at 25
  - excludes `rss` rows and rows with an `origin_feature`
  - answers `304` on a matching `If-None-Match`
- Middleware: a `cp_` key gets its own bucket and doesn't call `getUser`.

## Security checklist

- [ ] Every device-key route filters by `user_id` in code. The service-role key bypasses row-level security.
- [ ] Only key hashes are stored; the key is shown once; revoking takes effect at once.
- [ ] The digest returns short fields only, never `raw_text`, embeddings or email content.
- [ ] Device keys can't call any other route. The other routes still accept only a session token, because `getUser` rejects `cp_` keys.
- [ ] Keys don't appear in logs: don't log `Authorization` headers.
- [ ] HTTPS only (Vercel's default).

## Fixes noticed while reading (separate from this plan)

1. **The hourly automation catch-up isn't scheduled.** `app/api/cron/run-automations/route.ts` says it "runs every hour", but `vercel.json` lists only `/api/cron/ingest-feeds`, daily. Add it to `crons`, or change the comment. The Hobby plan allows only daily cron jobs.
2. **Page text extraction is crude.** `process-url` removes tags with regular expressions, so menus, ads and cookie notices are sent to the model along with the article, up to 15,000 characters. Pulling out the `<article>` or `<main>` text first would make summaries cleaner and cheaper.
3. **A table is created at run time through an `execute_sql` RPC.** `process-url` creates `knowledgebase` with `supabaseAdmin.rpc('execute_sql', …)` when the table is missing. Check in Supabase that this function can't be called by the `anon` or `authenticated` roles. If it can, anyone could run SQL. Better still, remove the run-time creation; the migration already creates the table.
4. **Unknown callers share one rate-limit bucket.** All unidentified callers share `anonymous`, so one noisy client can block the others. This plan fixes that for device keys only.

## Effort

- CorePragya Phase 1: about a day.
- CorePragya Phase 2: half a day.
- CorePragya Phase 3: half a day.
- CorePragya Phase 4: half a day.
- Hub side: about half a day, after Phase 1.

## Open questions

1. Should the digest include PDFs and notes by default, or only links?
2. How many items a morning before the briefing gets too long: 3, 5?
3. Should "heard in the briefing" be written back to CorePragya, as a mark on the item, for an unread view there? That would need a second scope, `digest:write`. The hub can keep track on its own side instead.
