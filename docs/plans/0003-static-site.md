# Troll Explorer: Plan 0003, Static Site

| | |
|---|---|
| Status | Complete: phases 0 to 4. Published 2026-11-30; the owner confirmed removing and restoring a visit, and reported that the live checks passed |
| Created | 2026-11-30 |
| Completed | 2026-11-30 |
| Requirements | Based on [requirements](../requirements.md) v1.5; produced v1.6 |
| Relates to | [Plan 0002](0002-deployment.md) |

## 1. Goal

Manage content in the application, running locally. Publish the public pages (gallery, visit
pages and public map) as static files on a `gh-pages` branch, served by GitHub Pages.

```
Local machine                                           GitHub
SQLite ───┐
          ├─► exporter ─► data/site/ ─► check ─► push ─► gh-pages branch ─► Pages ─► visitors
Lightroom ┘                   ▲
React public pages ─► build ──┘
```

The published site has no server, database, sign-in or Adobe connection. Owner code stays local.

## 2. What changes for the requirements

A static site must hold copies of the photos, which reverses the "live reference" decision.
The owner approved this on 2026-11-30. Requirements v1.6, approved the same day, records these changes.

| Requirement | Now | With a static site |
|---|---|---|
| IMG-1, IMG-2 | Images come live through the back end and are never saved | Copies are saved locally and published. Still true inside the local application |
| PUB-1 | Unpublishing takes effect at once | Takes effect at the next site publish, plus up to about 10 minutes of caching |
| PUB-4 | Edits appear when saved | Edits appear at the next site publish |
| IMG-3, IMG-5, `no-store` | Access checks and rate limits | Not needed: only published content is exported |
| IMG-4 | Placeholders when Lightroom is unavailable | The site no longer depends on Lightroom or its authorisation |
| Section 2.2 | Internet hosting is out of scope | In scope, as static files only |
| GEO-5, PUB-5 | No metadata or private data in public output | Unchanged, and checked before every publish |

### Consequences to accept

- **Publication is hard to take back.** Anyone can copy the site, including photo locations
  (GEO-4). Removing a photo takes it off the site, but GitHub may keep the old files
  retrievable by commit ID for some time.
- **Repository visibility.** The repository is public, so GitHub Pages is free
  for it
  ([GitHub Pages limits and plans](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).
- **Size.** A published site is limited to 1 GB, with a soft limit of 100 GB of traffic a month.
  At the measured 1.1 MB for each photo (below), that is about 900 photos. The 46 photos
  published on 2026-11-30 take about 50 MB. The capacity target of 20,000 photos is **not**
  reachable on GitHub Pages.

## 3. Design

### 3.1 Exporter (back end)

A command, `python -m app.export`, in a new `backend/app/export/` package.

- Reads published visits only, and builds data with the existing public types and
  `public/views.py`, so one allow-list of public fields serves both the app and the site. The
  gallery and map queries move out of `public/routes.py` so both can use them.
- Writes:

  ```
  data/gallery.json         every published visit, newest first, with filter options
  data/map.json
  data/visits/<id>.json
  data/config.json          map tile address and attribution
  images/<photo id>-<size>.jpg
  ```

  The output folder is `data/site/`.
- Fetches images with `Library.image`, which already removes metadata, using the stored
  Lightroom connection. It waits and retries when rate limited.
- Keeps downloaded images in `data/image-cache/` (ignored by git), so later publishes fetch only
  new photos. Copies of photos no longer published are deleted. **Edits made in Lightroom are
  picked up only with `--refresh-images`**, which fetches everything again and also reveals
  photos deleted there.
- Builds the output from empty each time, so unpublished content cannot linger.
- Stops with a clear message, leaving no output, if any image cannot be fetched or the content
  changes while it runs. Photos that Lightroom no longer provides are all listed.
- Refuses to write an empty site without `--allow-empty`.
- Runs the output checks of section 3.3 step 3 before finishing. They also reject the IDs of
  drafts and of unpublished trolls, and application secrets.

Image sizes: the pages use `thumbnail2x`, `640`, `1280` and `2048`. Export only `640` and
`2048`, and map the other two to them. This saves space, at the cost of phones downloading a
larger file in the photo viewer. The choice can be changed later.

Measured on 2026-11-30 across all 46 published photos:

| Sizes exported | Per photo (mean) | Photos in 1 GB, about |
|---|---|---|
| `640` and `2048` (chosen) | 1.08 MB | 900 |
| `640` and `1280` | 0.39 MB | 2,500 |
| All three | 1.39 MB | 700 |

### 3.2 Static front end

A second build of the same React code, `npm run build:site`, with its own entry point.

- **Routes:** only `/`, `/gallery/map` and `/gallery/<visit id>`. No sign-in link, settings or
  owner pages are in the bundle.
- **Data source:** the public pages get data, image addresses and map settings from one
  replaceable source. The local app's source calls `/api/...`; the site's reads the JSON files.
  The page components stay shared.
- **Filters and paging:** done in the browser, matching the current rules (24 per page, country
  ignoring case).
- **Base path:** a project site lives under `/troll-explorer/`, so assets, data, images and the
  router all use a configurable base.
- **Addresses:** clean URLs (PUB-3). `python -m app.export.pages` adds the build to the
  exported content and writes a copy of `index.html` for each route
  (`gallery/map/index.html`, `gallery/<id>/index.html`) and a `404.html` for anything else. This
  also leaves a place for link previews (GAL-4) later.
- **Layout:** a public header and the artist credit (GAL-5), shared with the local app.
- **Building and previewing:** `scripts/build-site.sh` runs the export, the front-end build and
  the assembly. With `--preview` it then serves the site at
  `http://localhost:4173/troll-explorer/`, answering unknown addresses with `404.html` as GitHub
  Pages does. `SITE_BASE` changes the base path.
- **Checks on the pages:** every route has its page, the page loads only files under the base
  path, and no script refers to the local application's addresses.

### 3.3 Publish script

`scripts/publish.sh` runs these steps and stops at the first failure. Steps 1 to 3 are
`scripts/build-site.sh`; steps 4 and 5 are `python -m app.export.publish`.

1. Export data and images.
2. Build the front end, add it to `data/site/` and add `.nojekyll`.
3. **Check the output:**
   - only expected file types and paths;
   - no Lightroom asset, album or catalog IDs, owner email or Google ID in any file;
   - no metadata in any JPEG;
   - total size below 1 GB, with a warning at 800 MB.
4. Show a summary: visits and photos added, changed and removed, and total size.
5. Ask for confirmation, then push.

Before showing the summary, the publish step checks the output again and stops if it no longer
matches what is published in the database. It checks the database once more after the answer.
It does nothing if the site is unchanged, and refuses to replace a `gh-pages` branch it did not
make, one that changed while it was waiting, or to publish a site built for the wrong base path.

Previewing without pushing is `scripts/build-site.sh --preview`. The exporter's
`--refresh-images` and `--allow-empty` are passed on to it; the second guards against pointing
at the wrong database.

**Branch handling.** Each publish replaces `gh-pages` with a single commit that has no parent,
and force-pushes it. This stops old images piling up in the repository's history. The script
builds the commit with a temporary git index, so the checked-out branch and working files are
never touched. Only new or changed files are normally uploaded. The branch is generated output:
never edit it by hand or merge it.

### 3.4 In the local application

**Publish** on a visit now also means "include in the next site publish", and the wording says
so. Preview and the local public pages keep working.

## 4. Phases

One branch and pull request each, as before.

| Phase | Work | Done when |
|---|---|---|
| 0. Preparation | Update the requirements, including the rights and Adobe items in sections 9 and 11; measure real image sizes (both done) | Requirements v1.6 approved |
| 1. Exporter | Shared queries, export package, image cache, output checks | Tests with fake Lightroom show drafts and private values never appear, unpublished files go, and a failed image stops the export |
| 2. Static front end | Replaceable data source, site entry point, base path, filters; add the site build to CI | Tests pass for both builds, and the preview works at 360 px under the base path |
| 3. Publishing | Publish script and branch push; enable Pages on `gh-pages`; README | A real publish is live, and unpublish then republish removes the visit |
| 4. Live checks | Real iOS and Android phones, map tiles, direct links and reloads | Acceptance criteria 4 and 5 pass on the live site |

Possible later work: a **Publish site** button with progress in the app, a notice when the site
is out of date, link previews (GAL-4) and a custom domain.

## 5. Decisions and checks

Decided on 2026-11-30:

| Item | Decision |
|---|---|
| Stored copies of photos | Approved. The photos are the owner's own, with full usage rights |
| Repository | Public. A search of its history that day found no secret files, no values of the secrets or owner email in `.env`, and no matches for common key formats in file contents. Commit author details are public |
| Size limit | Accepted. If the site outgrows GitHub Pages, find another way to publish |
| Image sizes | `640` and `2048`; change later if needed |
| Site address | The `github.io` project address; a custom domain can follow |
| Branch | `gh-pages`, replaced by a single commit at each publish |
| Photo and artist rights | The owner is the photographer and states that no further usage rights are needed |
| Photographs of the trolls | The owner's position is that the trolls are in public places, so photos of them may be shared for non-commercial use. The site is not used commercially: no advertising, sales or paid access |
| Adobe terms | The owner's position is that the API does not restrict this, as it only supplies the owner's own photos. Adobe's terms have not been reviewed for this plan |

Search engines may index the site; nothing is done to prevent it. No checks block the first
publish. Credit to Thomas Dambo as the trolls' artist, and the unofficial-project notice, stay
on every page (GAL-5).

## 6. Risks

| Risk | Action |
|---|---|
| The command and the running app both refresh the Adobe token | Adobe did not replace the refresh token in testing. If that changes, stop the app while publishing, or move publishing into the app |
| Outgrowing 1 GB | Size check on every publish; then smaller sizes or another static host. The output works on any static host |
| Public map tile usage | Keep attribution; the provider is configurable. Check tiles on the live site |
| Local and static pages drifting apart | Shared components and public types; CI builds and tests both |

## 7. Effect on the deployment plan

GitHub Pages replaces the AWS move as the way to make the gallery public. Containers and its
other AWS preparations are then not needed for publishing. Backups still matter: the database
remains the only copy of stories and captions that can be edited.
