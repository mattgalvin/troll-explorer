# Troll Explorer: Plan 0005, Quality and Security Checks

| | |
|---|---|
| Status | Complete: all phases. Every finding is fixed or accepted. Approved 2026-12-01 |
| Created | 2026-12-01 |
| Completed | 2026-12-01 |
| Requirements | Based on [requirements](../requirements.md) v1.7; produced v1.8 (capacity) |
| Takes over | Section 3.3 of [plan 0002](0002-deployment.md) |

## 1. Aim

Check the application and the static site against the non-functional requirements (section 7),
and write the end-to-end tests that were planned but not written. Done when every finding is
fixed or recorded as accepted.

Already done since plan 0002 was written: the front-end bundle is below the build's 500 kB
warning, and the owner has checked the published site's troll page and photo viewer on a phone.

Containers, backup and restore, the final walk-through and hosting stay in plan 0002.

## 2. Rules

- **Real data is not used or changed.** Tests and measurements use made-up data in temporary
  databases. Nothing calls Adobe or Google.
- **No test shortcuts in the application.** The test set-up supplies the fake Lightroom service
  and a signed-in session from outside. No setting turns off sign-in or redirects the
  application's calls.
- **Findings** are recorded in section 6 with a severity. Small fixes are made in the phase that
  finds them. The owner decides on any finding to be accepted, and on any fix that is large or
  changes the requirements; large fixes get their own plan.
- **The repository is public.** A security weakness is fixed before its details are committed.

## 3. Checks

### 3.1 Security (requirements 7.1)

| Area | Check |
|---|---|
| Access | Every private route refuses signed-out requests and, where it changes state, a missing or wrong CSRF token. A test lists the routes, so that a new one cannot be missed |
| Public data | Drafts, Lightroom identifiers, tokens and account details are absent from public responses and the site (PUB-5) |
| Sign-in and sessions | Google and Adobe sign-in flows, cookie settings, expiry, sign-out, rate limits |
| Input and output | Validation, Markdown rendering, outbound links, Lightroom identifiers and addresses |
| Tokens and logs | Encryption at rest; no tokens or personal data in logs or error messages |
| Browser protections | Response headers such as content security policy and framing, in the application and as far as GitHub Pages allows on the site |
| Publishing | What reaches the `gh-pages` branch, and how the publish checks could be bypassed |
| Repository | No secrets or private data in the files or the history |
| Dependencies | Known vulnerabilities in back-end, front-end and CI dependencies |

One finding is already known: `npm audit` reports a critical advisory for `cross-spawn`
(GHSA-ghv9-86vm-4v8m).

### 3.2 End-to-end tests

Playwright drives the built front end and the real back end, with a fake Lightroom service:

1. Add a troll from an album, choose photos and save a draft.
2. Confirm that a signed-out visitor cannot see the visit or its images.
3. Publish, and view it signed out in the gallery, visit page, viewer and map.
4. Unpublish, and confirm that it is gone.
5. Export a static site from the same data and check its public pages.

### 3.3 Accessibility, browsers and narrow screens (requirements 7.3)

- **Automated:** axe-core against WCAG 2.1 A and AA rules on every page, public and owner, in
  light and dark colour schemes.
- **By hand:** keyboard use, focus order, names for controls and images, zoom to 200%. Automated
  rules find only some problems, so the results will say what was and was not checked.
- **Screen reader:** the owner may try the public pages with a phone's screen reader. Optional.
- **Browsers:** the end-to-end tests and page checks in Playwright's Chromium, Firefox and
  WebKit. These stand in for Chrome, Edge, Firefox and Safari but are not those browsers; the
  owner checks the published site on the real browsers available to them.
- **Narrow screens:** public pages at 360 px, with no sideways page scrolling.

### 3.4 Performance and capacity (requirements 7.2)

- Generate 200 trolls, each with one visit of 10 photos: 200 visits and 2,000 photos.
- Time the public and owner requests, and the pages that show every troll: gallery, maps,
  **Manage trolls** (including dragging) and Visits.
- Measure when public page text and layout are usable on a simulated 4G connection, against the
  limit of 2.5 seconds. Images come from the fake service, so Adobe's speed is not measured.
- Capacity is tested in the local application only. The static site is measured at today's real
  size; if it reaches GitHub Pages' 1 GB limit, it moves to new hosting.

## 4. Decisions for approval

Accepted with the approval of this plan on 2026-12-01.

| Decision | Choice |
|---|---|
| New tools | `@playwright/test` and `@axe-core/playwright` (front-end development dependencies); Playwright's Chromium, Firefox and WebKit, downloaded from Playwright's servers (several hundred MB); `pip-audit` from PyPI, run without adding it to the project |
| System libraries | The browsers may need Linux libraries. The owner runs the install command, which needs `sudo` |
| Simulated 4G | 9 Mbit/s download, 1.5 Mbit/s upload, 150 ms delay |
| Everyday checks | The end-to-end tests run in Chromium in CI and `scripts/check.sh`. Other browsers, capacity and performance run only on request |
| Dependency audits | Run in this plan and on request, not in CI, so that a new advisory cannot block unrelated work |

## 5. Phases

One branch and pull request each, merged after review. Every phase passes `scripts/check.sh`.

| Phase | Work | Done when |
|---|---|---|
| 0. Documents | Commit this plan; point plan 0002 to it | Merged to `main` |
| 1. Security | Section 3.1 | Findings are fixed or accepted |
| 2. End-to-end tests | Section 3.2 | The tests pass in CI and locally |
| 3. Accessibility and browsers | Section 3.3, reusing the phase 2 set-up | Findings are fixed or accepted; the owner has checked the real browsers |
| 4. Performance and capacity | Section 3.4 | Results are recorded; findings are fixed or accepted |
| 5. Close | Publish any public page fixes; update requirements if needed; complete this plan | The live site shows the fixes |

## 6. Findings

| # | Phase | Severity | Finding | Outcome |
|---|---|---|---|---|
| 1 | 1 | Low here | `cross-spawn`, used by the linter, had an advisory (GHSA-ghv9-86vm-4v8m) rated critical. It concerns Windows; the project runs on Linux | Fixed: updated to 7.1.2 |
| 2 | 1 | Medium | The interactive API page ran scripts from a public CDN on the application's own address, so they could act as the signed-in owner | Fixed: off unless `API_DOCS=true` |
| 3 | 1 | Low | Other sites could frame the application, and answers did not forbid guessing content types or storing private data | Fixed: protective headers |
| 4 | 1 | Low | The static site had no content security policy | Fixed: set in the page |
| 5 | 1 | Low | Other users of the computer could read the database file | Fixed: owner only |
| 6 | 1 | Low | A database error written to the log could include stored values | Fixed: values are left out |
| 7 | 1 | Low | CI actions were named by tags, which can be moved to other code | Fixed: named by commit |
| 8 | 1 | Low | Disconnecting Lightroom deletes the stored tokens but does not revoke them at Adobe | Accepted 2026-12-01; access can be removed in the Adobe account |
| 9 | 1 | Information | GitHub Pages sends no headers, so another site can frame the static site, which has nothing to act on | Accepted 2026-12-01 |
| 10 | 1 | Low | The application's pages do not restrict which scripts run, because the development server needs scripts written into the page | Accepted 2026-12-01; to be added with the production server (plan 0002) |
| 11 | 1 | Low | The application answers any host name, and `/api/config`, `/api/health` and the API description have no rate limit. It is reachable from this computer only | Accepted 2026-12-01, until hosting is planned |
| 12 | 1 | Low | The `main` branch on GitHub is not protected | Fixed by the owner: force pushes and deletion are blocked |
| 13 | 1 | Information | A personal email address is in the public commit history | Accepted 2026-12-01: the history stays, and the address is not changed for now |
| 14 | 3 | Medium | Text was too faint to meet contrast rules: links, secondary text and coloured messages and badges in light mode, and secondary and error text in dark mode | Fixed: darker colours in light mode, lighter in dark |
| 15 | 3 | Medium | Photo buttons showed nothing when the keyboard was on them | Fixed |
| 16 | 3 | Low | Links within text, including the map credit in WebKit, were marked by colour alone | Fixed: underlined |
| 17 | 3 | Low | The owner menu held an element that a menu may not hold | Fixed |
| 18 | 3 | Low | Every page had the same title | Fixed: the page's heading, then the site name |
| 19 | 3 | Low | Dots on a visit's map took keyboard focus without a name | Fixed |
| 20 | 3 | Low | The Visits table made a narrow page scroll sideways | Fixed: the table scrolls by itself |
| 21 | 3 | Low | The borders of text fields and lists are faint, below the 3:1 contrast rule | Fixed 2026-12-01, with checkbox borders; a test measures them |
| 22 | 3 | Low | The header scrolls sideways, hiding its last item, for a signed-in owner at 320 px, and for **Sign in** at 360 px with wider text spacing. The static site is not affected | Accepted 2026-12-01; owner screens are designed for desktop |
| 23 | 3 | Information | A photo's text alternative gives the troll's name and a number, not what the photo shows. Captions appear beside photos | Accepted 2026-12-01 |
| 24 | 3 | Information | Escape does not close a map popup while the keyboard is on its marker. It has a close button, and the list under the map gives the same links | Accepted 2026-12-01 |

### Phase 1 results (2026-12-01)

| Area | Result |
|---|---|
| Access | Every route outside a short open list refuses signed-out requests, and every change needs the CSRF token. Tests now cover all routes, including new ones |
| Public data | Public answers and the export are built field by field from published visits only. No finding |
| Sign-in and sessions | State, nonce, PKCE, token verification, cookie settings, expiry and sign-out reviewed. Findings 8 and 11 |
| Input and output | Validation, Markdown, links, Lightroom identifiers and addresses, and image metadata removal reviewed. No finding |
| Tokens and logs | Tokens are encrypted; logs omit query strings and Lightroom addresses. Findings 5 and 6 |
| Browser protections | Findings 2 to 4, 9 and 10 |
| Publishing | Content, file checks and the branch update reviewed. No finding |
| Repository | All 579 file versions in 45 commits, and the commit messages, searched for the current secrets, account details and Lightroom identifiers, and for common key formats. None found. Finding 13 |
| Dependencies | `npm audit` clean after finding 1; `pip-audit` found nothing in the back end. Finding 7 |

Not checked: GitHub's secret scanning and dependency alert settings, which the access used could
not read.

### Phase 3 results (2026-12-01)

All against made-up data. 158 browser tests pass in Chromium, Firefox and WebKit.

| Area | Result |
|---|---|
| Automated rules | axe-core, WCAG 2.1 A and AA: public pages of the application and static site at desktop and 360 px, and owner pages with their main dialogs, in light and dark. No faults remain that the rules find. Findings 14, 16 and 17 |
| Keyboard | Tab order on the public pages, the photo viewer, the owner menu and map markers. Findings 15, 19 and 24 |
| Page titles and text alternatives | Findings 18 and 23 |
| Narrow screens and zoom | Public pages do not scroll sideways at 360 or 320 px; owner pages do not at 640 px (200% zoom). Findings 20 and 22 |
| Text spacing | Public pages at 360 px with wider spacing. Finding 22 |
| Field and checkbox borders | Finding 21 |
| Browsers | Playwright's Chromium, Firefox and WebKit. On 2026-12-01 the owner checked the published site in a desktop browser, at desktop and 360 px widths, and on a Samsung S24 phone: all worked. Those are the real devices available; Safari, including on iOS, was not checked on a real device |

Not checked: screen readers; adding and editing with the keyboard from start to finish; dragging,
which has keyboard tests of its own in the front-end tests; and whether photo captions and
descriptions are meaningful.

### Phase 4 results (2026-12-01)

Measured on the owner's computer with the built front end, a temporary database, the fake
Lightroom service and Chromium. Page times are the middle of three loads in a new browser, until
the page's text and layout can be used. 4G is as in section 4, applied by the browser. The static
site was served compressed over HTTPS by the test server, not by GitHub Pages. **No finding:**
every limit is met.

**Public pages on simulated 4G** (limit 2.5 seconds):

| Page | Static site, today's size | Application, today's size | Application, capacity |
|---|---|---|---|
| Gallery | 0.7 s | 1.8 s | 1.9 s |
| Visit | 1.3 s | 2.4 s | 2.4 s |
| Map | 1.3 s | 1.9 s | 2.0 s |

Today's size is 7 trolls with 9 photos each. The static site is what internet visitors use; the
application is not reachable from the internet and does not compress what it sends.

**Capacity** (200 trolls, 200 visits, 2,000 photos, no slowed connection):

| Measure | Result |
|---|---|
| Public and owner requests | 5 to 24 ms, at most 58 kB |
| Gallery, visit and troll pages | 0.1 to 1.1 s |
| Both maps, **Manage trolls** and Visits | About 0.9 s |
| Dragging a troll | A frame every 17 ms, with no longer gap; the new order saved in 0.2 s |
| Images | Loaded as needed: **Manage trolls** and Visits asked for about 40 of 200 covers before scrolling |

Not measured: the time Adobe takes to supply images; a slower processor, such as a phone's; the
development server that `scripts/dev.sh` runs; and the site on GitHub Pages itself.

### Phase 5 results (2026-12-01)

| Item | Result |
|---|---|
| Findings | 24 recorded: each is fixed or accepted. Phase 4 added none |
| Publishing | The public page fixes were published, and the owner checked the live site (phase 3 results). Phase 4 changed no application or site code |
| Requirements | No change beyond v1.8 |
| Left for later | The script restriction in finding 10, with the production server in [plan 0002](0002-deployment.md). The accepted findings, and what each phase lists as not checked, stay as recorded |

## 7. Risks

| Risk | Action |
|---|---|
| Browser tests fail intermittently | Wait on what the page shows, not on fixed times; fix or remove an unreliable test |
| Playwright does not run fully under WSL | CI runs the same tests; report any check that cannot run locally |
| Findings are larger than expected | Record them and give large fixes their own plan |
| The fake Lightroom service differs from Adobe | Base it on the existing test fakes; the owner's normal use remains the check against Adobe |
