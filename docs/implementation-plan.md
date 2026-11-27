# Troll Explorer: Implementation Plan

| | |
|---|---|
| Status | Approved, v1.0; phases 0 to 4 complete, phase 5 in review |
| Date | 2026-11-27 |
| Based on | [requirements.md](requirements.md), approved v1.5 |

## 1. Approach

- **Working slices:** each phase ends with something usable end to end, with tests.
- **Native development first:** Python and Node.js run directly in WSL. Docker arrives in phase 6.
- **GitHub pull requests:** one branch and one pull request per phase, merged after review.

## 2. Technology

| Area | Choice |
|---|---|
| Back end | Python, FastAPI, Uvicorn (single process) |
| Python tooling | uv, Ruff, mypy, pytest, respx (fakes Adobe and Google calls) |
| Data | SQLite, SQLAlchemy 2, Alembic, pydantic-settings |
| Outbound HTTP | httpx (asynchronous), certificate verification on |
| Google sign-in | OpenID Connect with httpx; joserfc verifies ID tokens |
| Token encryption | `cryptography` (Fernet) |
| Front end | React, TypeScript, Vite |
| UI | Mantine (core, form) |
| Front-end data and routing | TanStack Query, React Router |
| Maps | Leaflet with react-leaflet and a marker clustering plugin; OpenStreetMap tiles, configurable |
| Story rendering | react-markdown with raw HTML disabled |
| Front-end tests | Vitest, Testing Library, Playwright |
| CI | GitHub Actions |

Current stable versions are chosen in phase 0 and locked.

## 3. Architecture

```
Browser ── https://localhost:8443 ──► FastAPI ──► SQLite
                                        │
                                        ├──► Google (sign-in)
                                        └──► Adobe Lightroom (albums, metadata, images)
```

- **Development:** the Vite dev server listens on `https://localhost:8443` and forwards `/api`, `/auth` and `/callback` to Uvicorn on port 8000. The browser sees one origin.
- **Packaged:** one container in which FastAPI serves both the API and the built front end over HTTPS.
- **Port:** 8443 matches the Adobe redirect address already registered. The existing Lightroom viewer uses the same port, so only one can run at a time.

### 3.1 Repository layout

```
backend/
  app/
    main.py, config.py, db.py
    auth/        Google sign-in, sessions, CSRF
    lightroom/   OAuth, API client, token storage, image delivery
    trolls/      models, rules, routes
    visits/      models, rules, routes, publishing
    public/      signed-out routes
  migrations/
  tests/
frontend/
  src/ (api, features, components, pages)
  tests/
docker/
docs/
scripts/         certificate, backup and restore
spikes/          throwaway investigations
```

### 3.2 Data model

| Table | Columns (besides ID and timestamps) |
|---|---|
| `users` | google_sub (unique), email, display_name, last_sign_in_at |
| `sessions` | user_id, token_hash, csrf_token, expires_at |
| `adobe_connections` | user_id (unique), access_token_enc, refresh_token_enc, access_expires_at, catalog_id, status |
| `trolls` | user_id, public_id, name, latitude, longitude, description, country, region, year_built, official_url, status |
| `visits` | user_id, troll_id, album_id, visit_date, title, story, state, published_at, public_id |
| `photos` | visit_id, public_id, catalog_id, asset_id, caption, position, is_cover, captured_at, latitude, longitude, width, height, availability |

- Public identifiers are random strings.
- "One visit per troll" (VIS-2) and "one troll per album" (ADD-2) are enforced in service code, so later changes need no restructuring.
- A troll's visited state is derived from whether it has a visit.
- An album stops being marked as used when its visit is deleted. Choosing it again then relies on the duplicate warning (TRL-6).

### 3.3 API outline

| Access | Routes |
|---|---|
| Sign-in | `GET /auth/google/start`, `GET /auth/google/callback`, `POST /auth/logout`, `GET /api/me`, `PATCH /api/me` |
| Lightroom (owner) | `GET /api/lightroom/connect`, `GET /callback`, `GET/DELETE /api/lightroom/connection` |
| Albums (owner) | `GET /api/lightroom/folders/{id}`, `GET /api/lightroom/albums/{id}/summary`, `GET /api/lightroom/albums/{id}/photos`, `GET /api/lightroom/assets/{id}/{size}` |
| Trolls (owner) | `GET /api/trolls/used-albums`, `GET /api/trolls`, `GET/PATCH/DELETE /api/trolls/{id}`, `PUT /api/trolls/{id}/location`, `POST /api/trolls/with-visit`, `POST /api/trolls/duplicate-check` |
| Visits (owner) | `GET /api/visits`, `GET/PATCH/DELETE /api/visits/{id}`, `POST /api/trolls/{id}/visits`, `PUT /api/visits/{id}/photos`, `PUT /api/visits/{id}/album`, `POST /api/visits/{id}/check-photos`, `POST /api/visits/{id}/publish`, `POST /api/visits/{id}/unpublish`, `GET /api/visits/{id}/preview` |
| Public | `GET /api/public/visits`, `GET /api/public/visits/{public_id}`, `GET /api/public/map`, `GET /api/public/images/{photo_public_id}/{size}` |
| System | `GET /api/health`, `GET /api/config` |

Public routes use their own response types, which list only public fields (PUB-5).

### 3.4 Key designs

**Sessions.** Server-side sessions with a random token in a Secure, HttpOnly, SameSite=Lax cookie; only its hash is stored. State-changing requests need a CSRF token. Google sign-in uses state, nonce and PKCE.

**Lightroom client.** Port the logic in `~/projects/lightroom-browser` to httpx:

- Strip the `while (1) {}` response prefix and follow `links.next` for paging.
- Send credentials only to `https://lr.adobe.io`, including after redirects.
- Read `expires_in` as seconds or milliseconds.
- Limit concurrent calls and honour `Retry-After`.
- Refresh the one-hour access token under a lock, store the result encrypted, and mark the connection lapsed only when Adobe rejects the refresh token.

Certificate verification stays on, as the probe run succeeded with it. A custom certificate bundle can be configured if one is ever needed.

**Album summary.** Reads every photo in the album and returns the name, earliest capture date, median latitude and longitude, and photo count. Invalid dates (`0000-…`) and photos without a location are skipped. Longitude wrap-around at ±180° is not handled.

**Duplicate check.** A match is a distance under 250 m or closely similar normalised names.

**Image delivery.** The back end fetches the rendition, removes metadata segments from the JPEG in memory without re-encoding, and returns it with a private 10-minute cache header. Nothing is written to disk. Sizes are limited to `thumbnail2x`, `640`, `1280` and `2048`. Public requests are checked against the photo's publication state on every call, rate limited per visitor, and limited in concurrency so owner requests are not starved.

## 4. Phases

### Phase 0: Foundations

- Create `.gitignore` covering `.env`, token files, databases, certificates and `node_modules`; initialise git; check for secrets before the first push.
- Push to a private GitHub repository *(recommended)*.
- Install Node.js and uv.
- Back-end and front-end skeletons, configuration, `.env.example`, first migration, health check, structured logging.
- Local HTTPS on port 8443.
- Linting, formatting, type checks, test runners and CI.
- README with set-up steps.

**Done when:** a clean checkout follows the README to a page at `https://localhost:8443` showing a healthy back end, and CI passes.

### Phase 1: Sign-in

- Google sign-in with the single-owner allowlist, sessions, expiry and sign-out.
- CSRF protection, rate limit on sign-in, authorisation dependency for private routes.
- Application shell in Mantine (owner area designed for desktop), display name setting.

**Covers:** AUTH-1 to AUTH-6.
**Done when:** the owner can sign in and out, and other accounts are refused and leave no record.

### Phase 2: Lightroom connection and browsing

- First, confirm that listing album assets can return capture date and location in bulk, avoiding one request per photo. Also check folder listing and a large album.
  - *Result (2026-11-27):* `embed=asset` returns capture date, location and dimensions with the listing. Albums of up to 84 photos came back in one request in under a second. The library has 273 albums and folders.
- Connect, disconnect, encrypted token storage, refresh, lapsed state and reconnect.
- Folder and album browser starting at the troll folder; album photo grid with paging.
- Owner image delivery, placeholders, error and rate-limit handling.

**Covers:** LR-1 to LR-4, LR-6, LR-8, LR-10, IMG-1, IMG-2, GEO-5.
**Done when:** the owner can browse real albums and view photos, and the connection survives a restart.

### Phase 3: Add new troll

- Troll, visit and photo tables.
- Album summary and prefill.
- Review screen: name, movable pin, coordinates, date, photo selection, cover, story, optional troll fields.
- Duplicate check, used-album marking, single-transaction save.

**Covers:** ADD-1 to ADD-12, TRL-2 to TRL-4, TRL-6, TRL-9, VIS-2, VIS-3, VIS-7, GEO-1 to GEO-3, GEO-7.
A read-only view of the saved troll is included, so that a used album has somewhere to open. Managing trolls remains in phase 4.

**Done when:** a troll and draft visit can be created from a real album in a desktop browser, and a failed save creates nothing.

### Phase 4: Managing trolls and visits

- Troll and visit pages with edit and delete rules.
- Visit list with sorting and filters.
- Photo captions, order, cover, removal, newly added album photos, album change, unavailable photos.
- Add visit for an unvisited troll.
- Owner map with distinct markers, clustering, visited filter, navigation link.

**Covers:** TRL-1, TRL-7, VIS-1, VIS-8, VIS-9, LR-7, LR-9, LR-11 to LR-13, MAP-1, MAP-3 to MAP-5. Refinements after review added LR-14, LR-15, MAP-6 and TRL-10.
**Done when:** every owner action in the requirements works, with tests for the delete rules.

### Phase 5: Publishing and public gallery

- Publish, unpublish and preview; stable public addresses.
- Gallery, visit page, filters, paging, public map, all designed for phone and desktop.
- Uncropped thumbnails and cover photos in map popups on public pages too (LR-14, MAP-6), and the same photo viewer (LR-15).
- Public image route with publication checks, caching and limits.
- Photo locations, artist credit and unofficial-project notice.
- Link previews (server-rendered page metadata), if time allows. *Deferred (GAL-4 is optional and can only be fully tested once the site is online).*
- Tests proving drafts, private fields and Lightroom identifiers cannot be reached signed out.

**Covers:** PUB-1 to PUB-6, GAL-1 to GAL-5, MAP-2, IMG-3 to IMG-6, GEO-4.
**Done when:** acceptance criteria 3 to 6 pass, with public pages checked using phone browser emulation.

### Phase 6: Packaging and hardening

- Install Docker; build the image and Docker Compose set-up with a database volume.
- Run migrations on start; log to standard output.
- Backup and restore scripts, tested.
- Accessibility, browser and performance checks; security review.
- Complete documentation, including Google and Adobe set-up.
- Walk through all acceptance criteria.

**Done when:** every acceptance criterion passes from a clean checkout.

## 5. Testing

| Level | Scope |
|---|---|
| Unit | Prefill calculations, duplicate matching, publication rules, token expiry, metadata removal |
| API | Every route signed in and signed out, with Adobe and Google faked |
| Front end | Review screen, photo selection, error and placeholder states |
| End to end | Add, publish, view signed out, unpublish; using a fake Lightroom service |
| Manual | Real Google and Adobe accounts at the end of each relevant phase |

Automated tests never contact Adobe or Google.

## 6. Needed from the owner

| When | Item |
|---|---|
| Phase 0 | Create a GitHub repository and arrange push access from WSL; approve installing Node.js and uv |
| Phase 1 | Create a Google OAuth client with redirect `https://localhost:8443/auth/google/callback`; set the owner email in `.env` |
| Phase 2 | Copy the Adobe credential into this project's `.env` |
| Phase 6 | Approve installing Docker |

## 7. Risks and open items

| Item | Effect | Action |
|---|---|---|
| Real phones cannot reach the app while it is local only | Public pages are checked only by emulation | Check on real iOS and Android phones after the AWS move |
| Lightroom refresh token lifetime unknown | Public images stop when it lapses | Run `probe.py --recheck` periodically |
| Adobe terms on public display unconfirmed | May force a change to image delivery | Confirm before the AWS move; keep image delivery behind one interface |
| Bulk album metadata unverified | Slow prefill for large albums | Checked at the start of phase 2; fall back to limited parallel requests with progress |
| Many thumbnails against unknown Adobe limits | Slow or failed images | Lazy loading, concurrency limit, retries |
| Map tile usage terms | Public use may need another provider | Tile provider is configurable |

## 8. Not in this plan

AWS deployment and everything listed as out of scope in the requirements.
