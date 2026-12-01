# Troll Explorer: Requirements

| | |
|---|---|
| Status | Approved, v1.8 |
| Date | 2026-12-01 |
| Plans | See the [document index](README.md) |

Priorities: **Must** (required for the first release), **Should** (expected, can slip), **Could** (optional).

## 1. Purpose

Troll Explorer is a web application for documenting visits to [Thomas Dambo's trolls](https://www.thomasdambo.com/). The owner records each visit with photos selected from their Adobe Lightroom account, an optional story, and can publish it to a public gallery that anyone can browse without signing in. The application runs locally, and the public pages are published to the internet as a static site.

## 2. Scope

### 2.1 In scope for the first release

- Google sign-in restricted to a single owner account
- A troll list that the owner builds up by adding trolls from Lightroom albums
- Visit records with an optional story, one per troll
- Connecting an Adobe Lightroom account and selecting visit photos from it
- Publishing and unpublishing visits
- Public gallery and public map
- Publishing the public pages as a static site on GitHub Pages
- Owner map of visited and unvisited trolls
- A responsive web interface: public pages for phones and desktop, owner workflows for desktop
- Local development and single-machine operation, packaged to run in containers

### 2.2 Out of scope for the first release

- Multiple user accounts, sign-up, invitations and role management
- Trips that group several visits, and more than one visit record per troll
- Uploading photos directly to the application
- Adding a troll without a Lightroom album, including manual entry and bulk import (possible later)
- Private notes, per-photo location hiding and data export
- Visit ratings and practical tips
- Wishlist, trip planning and progress statistics
- Offline capture or an installable app
- Video
- Comments, likes or other visitor interaction
- Native mobile apps
- Automated import or scraping of troll data from third-party sites
- Hosting the application on the internet, including AWS. Only the static public site is hosted (section 4.9)

## 3. Users

| Role | Description | Can do |
|---|---|---|
| Owner | The one authorised Google account | Everything: manage trolls and visits, publish and unpublish |
| Public visitor | Anyone, not signed in | Browse published visits and the public map |

The application runs locally only and is not reachable from the internet. Public visitors on the internet use the static site (section 4.9), which holds published content only.

## 4. Functional requirements

### 4.1 Authentication and account

| ID | Priority | Requirement |
|---|---|---|
| AUTH-1 | Must | Sign in with Google (OpenID Connect). No local passwords. |
| AUTH-2 | Must | Only the email address set in server configuration may sign in. It must be verified by Google. Other accounts are refused with a clear message and no account is created. |
| AUTH-3 | Must | The owner can sign out, which ends the session on the server. |
| AUTH-4 | Must | Sessions expire after a configurable period (30 days). |
| AUTH-6 | Must | The data model links visits and trolls to a user record, so that more users can be added later without restructuring data. |

### 4.2 Trolls

The owner adds trolls with the "Add new troll" workflow below. No approval step is needed.

| ID | Priority | Requirement |
|---|---|---|
| TRL-1 | Must | View, edit and delete trolls. Trolls are created through the "Add new troll" workflow. |
| TRL-2 | Must | A troll has a name (required) and a location as latitude and longitude (required for it to appear on a map). |
| TRL-3 | Should | Optional fields: description, country, region or city, year built, official web link, status (active, damaged, removed, unknown). |
| TRL-4 | Must | Set or adjust the location by clicking or dragging a pin on a map, or entering coordinates. |
| TRL-6 | Should | Warn about a likely duplicate when a new troll has a similar name or is within a set distance of an existing one (250 m). |
| TRL-7 | Must | A troll with a visit cannot be deleted until the visit is deleted. |
| TRL-9 | Must | The design must not prevent adding trolls without an album or a visit later. |
| TRL-10 | Must | Where a photo has a location, the owner can set the troll's location from it ("Set troll location"): during photo selection for a new troll, when editing a visit, and while viewing the photo. For a saved troll the change is saved at once. |
| TRL-11 | Must | The owner sets the order of trolls by dragging them. Lists of trolls follow this order, in the application and on the static site. A new troll goes first. |

#### Add new troll workflow

It is very unlikely that a troll will be logged without photos in Lightroom, so adding a troll starts from an album.

1. The owner chooses **Add troll** on the **Manage trolls** screen and picks a Lightroom album.
2. The application reads the album and prefills a review screen.
3. The owner adjusts the values, selects photos and optionally writes about the visit.
4. Saving creates the troll and its draft visit together.

| ID | Priority | Requirement |
|---|---|---|
| ADD-1 | Must | The album step opens at the configured troll folder (LR-10) and allows browsing the rest of the library. |
| ADD-2 | Must | Albums already linked to a troll are marked. Choosing one opens the existing troll instead of creating another. |
| ADD-3 | Must | Prefill the troll name from the album name. |
| ADD-4 | Must | Prefill the visit date from the earliest capture date among all photos in the album. |
| ADD-5 | Must | Prefill the troll location with the median latitude and median longitude of all album photos that have a location, shown as a movable map pin. |
| ADD-6 | Must | Show the album's photos with none selected. The owner selects the photos for the visit and a cover photo (the first selected is the cover unless changed). |
| ADD-7 | Must | One review screen holds name, location, date, photos and story, plus the optional troll fields (TRL-3). Only name, location and date are required. |
| ADD-8 | Must | If values cannot be derived (empty album, or no capture dates or locations), leave them blank for the owner to enter. |
| ADD-9 | Must | Nothing is created until the owner saves. Saving creates the troll and the draft visit together, or neither. Cancelling creates nothing. |
| ADD-10 | Should | Warn about a likely duplicate before saving (TRL-6). |
| ADD-11 | Should | Show progress while a large album is read, and offer a retry if Lightroom fails. |
| ADD-12 | Must | Prefilled values are copied once. Later changes in Lightroom, such as renaming the album, do not change the troll's name, date or location. |

### 4.3 Visits

| ID | Priority | Requirement |
|---|---|---|
| VIS-1 | Must | View, edit and delete visits. Deleting requires confirmation, removes the application's photo references and keeps the troll, which becomes unvisited. Nothing in Lightroom is changed. |
| VIS-2 | Must | A visit belongs to exactly one troll and has a visit date (required). The first release allows one visit per troll, so a troll is either visited or not. The data model must allow several visits later. |
| VIS-3 | Must | A visit has an optional title and a story with basic formatting (Markdown, rendered safely). |
| VIS-7 | Must | New visits are drafts and stay private until published. |
| VIS-8 | Must | List the owner's visits in the troll order (TRL-11), sortable by date and filterable by country and publication state. |
| VIS-9 | Must | An unvisited troll offers **Add visit**, which starts by picking an album and then works like the new troll workflow, keeping the troll's existing details. |

### 4.4 Photos from Lightroom

Photos are managed in Adobe Lightroom. The application does not accept uploads and never changes the Lightroom library. The existing project `~/projects/lightroom-browser` (Flask) is the reference for authentication and API access.

| ID | Priority | Requirement |
|---|---|---|
| LR-1 | Must | The signed-in owner connects an Adobe account through Adobe OAuth, separately from Google sign-in, and can disconnect it. |
| LR-2 | Must | Adobe tokens are kept on the server, encrypted at rest, survive restarts and are refreshed automatically (access tokens last one hour). They are never sent to the browser. |
| LR-3 | Must | When Adobe authorisation has lapsed, tell the owner and offer to reconnect. Visit data is not lost. |
| LR-4 | Must | Browse Lightroom folders and albums with paging, and select several photos from the visit's album. |
| LR-6 | Must | A visit stores a reference to each selected Lightroom asset. Original files are never stored by the application. Display-size copies are stored only for the static site (IMG-7). |
| LR-7 | Must | Add captions, reorder photos, choose a cover photo and remove photos from a visit. These are stored in the application. |
| LR-8 | Must | Handle Adobe rate limits, errors and missing renditions with retries and a clear message. |
| LR-9 | Must | Report photos that have been deleted or are no longer accessible in Lightroom. |
| LR-10 | Must | The album step opens at a configurable Lightroom folder (default: "Thomas Dambo Trolls"). |
| LR-11 | Must | Each visit is linked to one album and takes photos only from it. Photos added to that album later can be selected when editing. |
| LR-12 | Should | The owner can change a visit's album, after confirming that the selected photos will be cleared. |
| LR-13 | Should | A selected photo later removed from the album, but still in Lightroom, stays on the visit until the owner removes it. |
| LR-14 | Must | Thumbnails show the whole photo in its own orientation, without cropping. This applies to owner and public pages. |
| LR-15 | Must | Selecting a photo opens a viewer. On phones it fills the screen; elsewhere it is sized to the photo, with a minimal border, over a greyed-out page. It steps through the photos with left and right controls, arrow keys or a swipe, going round from either end. This applies to owner and public pages. |

#### Image delivery: live reference

Decision: the application stores references, and fetches each image from Lightroom when it is viewed there. The static site is the exception: it holds copies of the published photos. This replaces the v1.5 decision against storing published copies. Copying on selection remains not chosen.

| ID | Priority | Requirement |
|---|---|---|
| IMG-1 | Must | In the application, images are served through the back end, which calls Lightroom using the owner's stored authorisation. Neither the application's pages nor the static site give browsers Adobe tokens or Lightroom addresses. |
| IMG-2 | Must | The application does not save image files to disk, the database or object storage, except as IMG-7 allows. |
| IMG-3 | Must | In the application, signed-out requests can fetch only images that belong to a published visit, addressed by application identifiers. Only approved display sizes can be requested: thumbnail (320 px), 640, 1280 and 2048 px on the long edge. |
| IMG-4 | Must | When an image cannot be loaded (in the application: Adobe unavailable, rate limit, lapsed authorisation or deleted asset), the page still shows the visit's text and map, with a placeholder for the image. |
| IMG-5 | Must | The application limits concurrent and per-visitor image requests so that public traffic cannot exhaust Adobe limits. |
| IMG-6 | Should | Allow browsers to cache the application's images briefly to reduce Adobe calls (up to 10 minutes). A browser may show a cached image for that long after unpublishing. |
| IMG-7 | Must | Publishing the static site may store copies of published photos on the owner's machine, outside source control, and in the site. The copies are 640 and 2048 px on the long edge, and the site's pages use them in place of the other sizes. |

Consequences accepted with this decision:

- The application's images depend on Adobe's availability and on a valid Lightroom authorisation. The static site's images do not.
- Lightroom edits and deletions show in the application, subject to caching. They reach the static site only when the owner has images fetched again (SITE-7).
- The application's pages may load more slowly than with stored copies.
- Copies of published photos can be taken by anyone, and cannot reliably be withdrawn.

### 4.5 Photo date and location

Decision: photo location data is used to help fill in visits and is shown publicly. A test on 2026-11-26 found a capture date and location fields (latitude, longitude, sublocation) on all 50 photos checked.

| ID | Priority | Requirement |
|---|---|---|
| GEO-1 | Must | Read the capture date of selected photos from Lightroom. |
| GEO-2 | Must | Prefill the visit date from the album (ADD-4). The owner can override it. |
| GEO-3 | Must | Prefill the troll location from the album (ADD-5). Nothing is applied until the owner saves. |
| GEO-4 | Must | Show the location of published photos publicly, taken from Lightroom asset metadata. |
| GEO-5 | Must | Publicly served images contain no embedded metadata such as device identifiers or GPS. Lightroom renditions met this in testing; keep an automated check, and check every image before the site is published. |
| GEO-7 | Must | Everything works with photos that have no location data. Manual entry is always available. |

### 4.6 Publishing

| ID | Priority | Requirement |
|---|---|---|
| PUB-1 | Must | Publish or unpublish any visit at any time. In the application this takes effect at once (see IMG-6 on browser caching). On the static site it takes effect at the next site publish, plus caching of about 10 minutes. |
| PUB-2 | Must | Preview a visit as the public will see it before publishing. |
| PUB-3 | Must | Each published visit has a stable public URL on the static site. |
| PUB-4 | Must | Edits to a published visit appear in the application's public pages when saved, and on the static site at the next site publish. The visit itself needs no re-publishing. |
| PUB-6 | Should | Publishing requires at least one selected photo. |
| PUB-5 | Must | Drafts, original images, Adobe tokens, Lightroom identifiers and account details are never exposed through public pages, APIs or the static site. Only photos in published visits are public. |

### 4.7 Public gallery

| ID | Priority | Requirement |
|---|---|---|
| GAL-1 | Must | Browse published visits without signing in, in the owner's troll order (TRL-11), showing cover photo, troll name, location and date. |
| GAL-2 | Must | A visit page shows the photos, story, troll details and locations. |
| GAL-3 | Should | Filter by country or troll, and page through large result sets. |
| GAL-4 | Could | Shared links show a title, description and image preview in messaging and social apps. This needs metadata written into each page of the static site. Not part of the first version of the site. |
| GAL-5 | Must | Credit Thomas Dambo as the artist, link to the official site, and state that Troll Explorer is an unofficial personal project. |

### 4.8 Maps

| ID | Priority | Requirement |
|---|---|---|
| MAP-1 | Must | Owner map showing all trolls in the list, with visited and unvisited clearly distinguished by more than colour. |
| MAP-2 | Must | Public map showing only trolls that have at least one published visit, linking to those visits. |
| MAP-3 | Should | Cluster markers when zoomed out. |
| MAP-4 | Could | Filter the owner map by visited or unvisited. |
| MAP-5 | Could | Open a troll's location in an external navigation app. |
| MAP-6 | Must | A troll's map popup, on the owner and public maps, shows its visit's cover photo when there is one. |

In the first release every troll is created with a visit, so a troll is unvisited only after its visit is deleted.

### 4.9 Static site

The public pages are published as static files, served by GitHub Pages from a `gh-pages` branch of this repository. The design is in the [static site plan](plans/0003-static-site.md).

| ID | Priority | Requirement |
|---|---|---|
| SITE-1 | Must | The site contains the gallery, visit pages and public map, with the same filters, paging, photo viewer and credit as the application's public pages. It needs no server, database, sign-in or Adobe connection, and includes no owner pages. |
| SITE-2 | Must | The owner builds and publishes the site with one command on their machine. |
| SITE-3 | Must | The site's content comes only from published visits, and it is built from empty each time, so unpublished and deleted content does not remain. |
| SITE-4 | Must | Before publishing, check that the output holds only expected files, no private data (PUB-5), no image metadata (GEO-5) and no more than 1 GB. Any failure, including an image that cannot be fetched, publishes nothing. |
| SITE-5 | Must | Show what will change and ask for confirmation before publishing. The site can be previewed locally without publishing. |
| SITE-6 | Must | Each publish replaces the `gh-pages` branch with a single commit, without changing the owner's working files or current branch. |
| SITE-7 | Must | The owner can have all images fetched from Lightroom again, to pick up edits and deletions. Otherwise only images not fetched before are fetched. |
| SITE-8 | Must | The site is not used commercially: no advertising, sales or paid access. |
| SITE-9 | Should | Publishing a site with no visits needs an explicit extra option. |

## 5. Data model (conceptual)

| Entity | Main attributes | Relationships |
|---|---|---|
| User | Google subject ID, email, created and last sign-in times | Owns trolls and visits |
| Troll | name, latitude, longitude, description, country, region, year, link, status, position in the owner's order | Has many visits |
| Visit | troll, Lightroom album ID, date, title, story, state (draft or published), publish time, public identifier | Has many photos |
| Photo | Lightroom catalog and asset IDs, caption, order, cover flag, capture time, latitude and longitude if available, dimensions | Belongs to a visit |
| Lightroom connection | encrypted tokens, expiry, status | Belongs to a user |

All entities record creation and update times.

## 6. Technical requirements

| Area | Requirement |
|---|---|
| Back end | Python (current stable release), FastAPI, REST API with generated OpenAPI documentation |
| Data access | SQLAlchemy with Alembic migrations |
| Database | SQLite initially. Avoid SQLite-only features so a move to PostgreSQL is a configuration change plus data migration. |
| Front end | React with TypeScript, built with Vite |
| Maps | Leaflet or MapLibre with OpenStreetMap-based tiles. The tile provider must be configurable and its usage terms and attribution followed. |
| Lightroom | Adobe Lightroom API over HTTPS with certificate verification enabled |
| Configuration | Environment variables. No secrets in source control. |
| Containers | Docker images for the application and a Docker Compose setup for local running. Database on a mounted volume. |

## 7. Non-functional requirements

### 7.1 Security and privacy

- HTTPS everywhere outside local development, and locally where the Adobe redirect address requires it.
- Adobe tokens give access to the owner's library: encrypt them and keep them out of logs.
- Session in a Secure, HttpOnly, SameSite cookie; CSRF protection on state-changing requests.
- Every private API operation checks authorisation on the server.
- Input validation, safe rendering of user text, and validation of Lightroom identifiers and links.
- Public identifiers are not sequential.
- Rate limiting on the application's sign-in and public endpoints.

### 7.2 Performance

- Public page text and layout are usable within 2.5 seconds on a typical 4G connection; image load time also depends on Adobe.
- Images are served at a size suited to the screen and loaded as needed.
- Capacity of the application: at least 200 trolls, each with one visit of 10 photos (200 visits and 2,000 photos).
- The static site is limited by GitHub Pages to 1 GB, about 900 photos at the sizes measured on 2026-11-30. The capacity above does not apply to it. If it reaches the limit, it moves to new hosting.

### 7.3 Usability and accessibility

- Public pages (gallery, visit pages and public map) work from 360 px wide to desktop. They are the main phone experience.
- Adding a troll and selecting Lightroom photos need only support a full desktop browser in the first release. Other owner screens are also designed for desktop.
- Current versions of Chrome, Safari, Firefox and Edge, including iOS Safari and Android Chrome.
- Aim for WCAG 2.1 AA.
- Forms keep entered data when a request fails.

### 7.4 Reliability and maintenance

- A documented way to back up and restore the database. Photos remain in Lightroom.
- Structured logs without secrets or personal data, and a health check endpoint.
- Automated back-end and front-end tests, including authentication and public/private access rules.
- Linting, formatting and type checks.
- Set-up instructions that take a new machine to a running application.

## 8. AWS readiness

Migration is not planned, and is not needed to publish the site. The application should stay ready for it:

- Keep application containers stateless apart from the configured database.
- Take all environment-specific settings from configuration.
- Log to standard output.
- Isolate database access so it can move to a managed service.

Likely targets, to be decided later: container hosting on ECS Fargate or App Runner (subject to availability at the time), PostgreSQL on RDS, and secrets in AWS Secrets Manager. SQLite on a local container volume is not suitable for running multiple instances.

## 9. Constraints and risks

| Risk | Mitigation |
|---|---|
| No official troll data feed was found, and automated fetches of the official site and troll map were refused (2026-11-26). | The owner enters troll data. No scraping. |
| The artwork, official photos and official descriptions belong to others. | Use only the owner's own photos and text, and credit the artist (GAL-5). The owner's position is that the trolls are in public places, so photos of them may be shared for non-commercial use (SITE-8). This has not been legally reviewed. |
| Public photo locations can reveal places other than trolls. Per-photo hiding was declined. Published copies cannot reliably be withdrawn. | The owner selects only suitable photos and can preview the site before publishing. |
| Adobe states the API is for entitled partner applications, and its 2023 developer terms allow Adobe to require approval before an application is distributed. | The owner's position is that this does not restrict publishing their own photos. Adobe's terms have not been reviewed. |
| Adobe authorisation may lapse, which stops the application's images and site publishing. A refresh token is issued, but how long it lasts is not yet known. | LR-3, IMG-4, and periodic rechecks with the test script. The published site is unaffected. |
| Photos must be synced to Lightroom's cloud before they can be selected. | Document this; a visit can be saved without photos. |
| Google sign-in needs a Google Cloud OAuth client and registered redirect addresses. | Include set-up in the project documentation. |
| Trolls may move, be damaged or be removed. | Troll status field (TRL-3). |
| The site may outgrow GitHub Pages. | Size check on every publish (SITE-4). The output works on any static host. |

## 10. Acceptance criteria for the first release

1. The owner can sign in with Google; any other Google account is refused.
2. The owner can connect Lightroom and, in a desktop browser, add a new troll by picking an album, check the prefilled name, date and location, select photos and save a draft visit.
3. A draft visit and its images cannot be reached without signing in.
4. After a site publish, a published visit appears in the gallery and on the public map of the static site, and these pages are usable at phone width.
5. Unpublishing removes it from both in the application at once, and from the static site, with its images, at the next site publish.
6. With Lightroom unavailable, the application's public pages still show text and maps with image placeholders, and the published static site is unaffected.
7. The application starts from a clean checkout with Docker Compose by following the documentation, and data and the Lightroom connection survive a restart. *(Deferred; see the [deployment plan](plans/0002-deployment.md).)*
8. No draft content, Lightroom identifier, account detail or image metadata is present on the static site.

## 11. Open questions

### Still to verify

1. How long does the Lightroom refresh token last? Recheck over the coming weeks. It still worked after 1.1 days (2026-11-27).

Adobe's terms on showing a user's Lightroom images to signed-out visitors have not been reviewed. The owner has decided this does not block publishing (section 9).

### Static site image sizes (2026-11-30)

All 46 published photos, fetched at each size with metadata removed.

| Size | Mean | Largest | All 46 |
|---|---|---|---|
| 640 | 85 kB | 112 kB | 3.9 MB |
| 1280 (not used on the site) | 306 kB | 382 kB | 14.1 MB |
| 2048 | 994 kB | 1,279 kB | 45.7 MB |

A photo takes about 1.1 MB on the site, so 1 GB holds about 900 photos.

### Lightroom test results (2026-11-26)

Script: `spikes/lightroom_probe`. Sample: 50 photos from the 3 albums in the "Thomas Dambo Trolls" folder; renditions of 3 photos.

| Topic | Result |
|---|---|
| Sign-in | Access token lasts 1 hour. A refresh token is issued, works immediately and was not replaced on refresh. |
| Certificate verification | On for the whole run, with no failures |
| Capture date | Present on all 50 photos |
| Location | Present on all 50 photos |
| Rendition sizes | thumbnail2x (320x213 for the samples), 640, 1280 and 2048 available; 2560 and fullsize returned 404 |
| Rendition metadata | No EXIF, GPS, device tags or XMP found in the available sizes |
| Rate limits | No rate-limit headers seen |

## 12. Decision log

| Date | Topic | Decision |
|---|---|---|
| 2026-11-26 | Audience | Single owner account |
| 2026-11-26 | Troll list | Added freely in the app by users (currently only the owner) |
| 2026-11-26 | Visit content | Photos, story and notes, rating and tips; no video |
| 2026-11-26 | Publishing | Public gallery |
| 2026-11-26 | Trips | Visits only, no trip grouping |
| 2026-11-26 | Maps | Owner troll map and public map; no wishlist or statistics |
| 2026-11-26 | Mobile | Responsive web, connection required |
| 2026-11-26 | Location data | Use photo GPS to suggest troll and date, and show it publicly |
| 2026-11-26 | Photo source (replaces direct upload) | Select photos from the owner's Lightroom account, by reference |
| 2026-11-26 | Image delivery | Live reference: images are fetched from Lightroom when viewed; no stored copies |
| 2026-11-26 | Tracking | One record per troll for now; several visits may be distinguished later |
| 2026-11-26 | Troll list at launch | Manual entry |
| 2026-11-26 | Optional extras | No private notes, per-photo location hiding or data export |
| 2026-11-26 | Hosting | Local only for the first release; public internet access comes with AWS |
| 2026-11-26 | Adding trolls (replaces manual entry) | Start from a Lightroom album; save creates the troll and a draft visit from one review screen |
| 2026-11-26 | Prefill | Name from album, date from first photo, location from the median of all photos |
| 2026-11-26 | Photo selection | None selected by default; only photos from the visit's album |
| 2026-11-26 | Album choice | Troll folder first, with browsing elsewhere |
| 2026-11-26 | Trolls without an album | Not in this release; do not prevent adding it later |
| 2026-11-26 | Deleting a visit | Keeps the troll |
| 2026-11-27 | Workflow details accepted | Used albums open the existing troll; first selected photo is the default cover; changing album clears photos after confirmation; photos removed from an album stay on the visit; publishing needs a photo |
| 2026-11-27 | Back-end framework | FastAPI |
| 2026-11-27 | Approval | Requirements approved, including the previously proposed defaults |
| 2026-11-27 | Phone support (replaces earlier mobile decision) | Phones are mainly for public viewing; adding trolls and selecting photos may be desktop only in the first release |
| 2026-11-27 | Visit content (replaces earlier decision) | Photos and an optional story; no rating or tips (VIS-4 and VIS-5 withdrawn) |
| 2026-11-27 | Site name | "Troll Explorer"; the owner's public display name is set in the app |
| 2026-11-27 | Photo rights | The Lightroom photos are the owner's own, with the right to display them. Adobe's API terms remain to be verified. |
| 2026-11-27 | Thumbnails | Match each photo's orientation, uncropped (LR-14) |
| 2026-11-27 | Map popup | Includes the cover photo (MAP-6) |
| 2026-11-27 | Layout and viewer | Photos in justified rows; viewer sized to the photo, with navigation and a dimmed background (LR-15) |
| 2026-11-27 | Troll location | The median of album photos is unreliable for spread-out albums; the owner can take the location from a chosen photo (TRL-10) |
| 2026-11-30 | Hosting (replaces AWS for public access) | The application stays local; the public pages are a static site on GitHub Pages, in a public repository |
| 2026-11-30 | Image delivery (adds to live reference) | The static site holds stored copies of published photos, at 640 and 2048 px |
| 2026-11-30 | Site address and branch | The `github.io` project address; a `gh-pages` branch replaced by one commit at each publish |
| 2026-11-30 | Site size | The 1 GB limit is accepted; find another way to publish if it is outgrown |
| 2026-11-30 | Rights | The owner is the photographer. Photos of trolls in public places are shared for non-commercial use only |
| 2026-11-30 | Adobe terms | The owner decided they do not restrict publishing the owner's photos; not reviewed |
| 2026-11-30 | Approval | Requirements v1.6 approved |
| 2026-11-30 | Search engines | The static site may be indexed; the site does nothing to prevent it |
| 2026-11-30 | Display name (replaces the 2026-11-27 site name entry in part) | No public display name; AUTH-5 withdrawn. The site is still named "Troll Explorer" |
| 2026-11-30 | Troll order (replaces newest first) | The owner orders trolls by dragging, and every list of trolls follows that order |
| 2026-11-30 | Visit list | Troll order by default; still sortable by date |
| 2026-11-30 | Phone photo viewer (adds to the 2026-11-27 viewer entry) | Full screen on phones; the dialog stays elsewhere. Zoom is not explicitly supported |
| 2026-11-30 | Approval | Requirements v1.7 approved with [plan 0004](plans/0004-site-enhancements.md) |
| 2026-12-01 | Capacity (replaces 500 trolls, 1,000 visits and 20,000 photos) | 200 trolls, one visit each, 10 photos per visit. Fewer than 200 trolls exist, and a second visit is very unlikely |
| 2026-12-01 | Site hosting (replaces in part the 2026-11-30 site size entry) | The capacity figures are for testing the local application. If the site reaches the 1 GB limit, it moves to new hosting |
| 2026-12-01 | Approval | Requirements v1.8: the capacity and site hosting changes |
