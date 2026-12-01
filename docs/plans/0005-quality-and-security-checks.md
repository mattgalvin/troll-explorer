# Troll Explorer: Plan 0005, Quality and Security Checks

| | |
|---|---|
| Status | Approved 2026-12-01 |
| Created | 2026-12-01 |
| Completed | Not completed |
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
| 1 | 1 | To be assessed | `cross-spawn` advisory GHSA-ghv9-86vm-4v8m | Open |

## 7. Risks

| Risk | Action |
|---|---|
| Browser tests fail intermittently | Wait on what the page shows, not on fixed times; fix or remove an unreliable test |
| Playwright does not run fully under WSL | CI runs the same tests; report any check that cannot run locally |
| Findings are larger than expected | Record them and give large fixes their own plan |
| The fake Lightroom service differs from Adobe | Base it on the existing test fakes; the owner's normal use remains the check against Adobe |
