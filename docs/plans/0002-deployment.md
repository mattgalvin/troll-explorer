# Troll Explorer: Plan 0002, Deployment

| | |
|---|---|
| Status | Deferred: not scheduled, and may not be carried out |
| Created | 2026-11-30 |
| Completed | Not completed |
| Requirements | Based on [requirements](../requirements.md) v1.5 |
| Split from | Phase 6 (packaging and hardening) of [plan 0001](0001-initial-implementation.md) |

## 1. Starting point

Phases 0 to 5 are complete. The application runs natively in WSL with `scripts/dev.sh`.

Already in place:

- Structured logs on standard output, and a health check.
- Set-up instructions for a native run, including Google and Adobe.
- Database migrations, applied by `scripts/setup.sh` and `scripts/dev.sh`.
- Automated back-end and front-end tests, linting, type checks and CI.

## 2. Effect of not carrying out this plan

These parts of the approved requirements stay unmet or unconfirmed:

| Requirement | State without this plan |
|---|---|
| Acceptance criterion 7: starts from a clean checkout with Docker Compose, and data survives a restart | Not met |
| Containers (section 6) | Not met |
| Packaged to run in containers (section 2.1) | Not met |
| Documented backup and restore (section 7.4) | Not met |
| Accessibility, WCAG 2.1 AA (section 7.3) | Not checked |
| Current browsers, including iOS Safari and Android Chrome (section 7.3) | Not checked systematically |
| Performance and capacity (section 7.2) | Not checked |

The AWS migration relies on container images (requirements section 8), so the packaging work is needed before then.

Until backups are scripted, the database can be copied by hand: stop the application, then copy `data/troll-explorer.db`. Keep `TOKEN_ENCRYPTION_KEY` from `.env` as well; without it the stored Lightroom connection cannot be read and Lightroom must be connected again.

## 3. Work

The parts are independent apart from the order noted, and can be taken up separately.

### 3.1 Containers

- Install Docker *(needs the owner's approval)*.
- FastAPI serves both the API and the built front end over HTTPS on port 8443, in one container. The redirect addresses registered with Google and Adobe stay the same.
- Docker Compose set-up with the database on a volume. Secrets and certificates are supplied at run time, not built into the image.
- Run migrations on start.
- Move the existing database into the volume without losing data.
- Document the container set-up.

**Done when:** acceptance criterion 7 passes.

### 3.2 Backup and restore

- Backup and restore scripts for both native and container runs, tested.
- Document them, including the need to keep the encryption key.

Can be done before 3.1 for native runs only.

**Done when:** a restored backup shows the same trolls, visits and published pages.

### 3.3 Quality and security checks

- Accessibility, browser and performance checks, including capacity: 500 trolls, 1,000 visits and 20,000 photos.
- Check public pages at 360 px width.
- Reduce the front-end bundle, which the build reports as larger than 500 kB.
- End-to-end tests with Playwright and a fake Lightroom service: add, publish, view signed out, unpublish. These were planned but have not been written.
- Security review.

**Done when:** findings are fixed or recorded as accepted.

### 3.4 Final walk-through

- Walk through all acceptance criteria from a clean checkout. Needs 3.1.

**Done when:** every acceptance criterion passes.

## 4. AWS move

The public pages are now to be published as a static site (see the [static site plan](0003-static-site.md)), so the AWS move is not needed to make them public.

This plan does not cover deploying to AWS. These items are to be handled when hosting is planned:

- The rate limiter identifies visitors by client address. Behind a proxy or load balancer, all visitors would appear as one.
- SQLite on a container volume does not support multiple instances.
- Link previews (GAL-4), search engine indexing and checks on real phones.
- Confirm Adobe's terms on showing images to signed-out visitors.
