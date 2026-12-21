# Troll Explorer

A personal application for documenting visits to Thomas Dambo's trolls. It runs only on the
owner's computer; the public pages are exported as a static site on GitHub Pages.

See [README.md](README.md) for set-up, running and publishing, and
[docs/requirements.md](docs/requirements.md) for what the application does.

## Documents

Before writing or changing anything in `docs/`, read the conventions in
[docs/README.md](docs/README.md). In short: `docs/requirements.md` is the one versioned
description of the application, and each round of work gets a new numbered plan in
`docs/plans/`. Completed plans are not rewritten.

## Checks

Run `scripts/check.sh` before committing code. It runs everything that CI runs, and takes several
minutes. While working, run only what you need:

| From | Command | Purpose |
|---|---|---|
| `backend/` | `uv run pytest tests/test_visits.py -k name` | Some back-end tests |
| `backend/` | `uv run ruff check . && uv run ruff format . && uv run mypy` | Lint, format, types (strict) |
| `frontend/` | `npm test -- tests/Manage.test.tsx` | Some front-end tests |
| `frontend/` | `npm run lint && npm run format && npm run typecheck` | Lint, format, types |
| `frontend/` | `npm run build && npm run build:site && npm run test:e2e` | Browser tests, which use the built files |

## Git

- Never commit or push to `main` directly. Work on a branch and open a pull request to `main`.
- CI (`.github/workflows/ci.yml`) must pass before merging. The ruleset for `main` requires its
  jobs (`backend`, `frontend` and `end-to-end`) by name, so update the ruleset when a job is added,
  renamed or removed.
- The owner merges pull requests.

## How it fits together

- `backend/app/` has one package per area (`auth`, `lightroom`, `trolls`, `visits`, `public`,
  `export`), assembled in `main.py`. The database is SQLite through SQLAlchemy.
- The front end is built twice: the application (`src/main.tsx`) and the static site
  (`src/site/main.tsx`). Both show the same public pages, which get their content through
  `PublicSource` (`src/public/source.ts`): from the API in one, from exported files in the other.
  A change to public content usually touches both sources, `backend/app/public/` and
  `backend/app/export/`.
- The TypeScript API types are written by hand. Change them together with the Pydantic schemas.

## Rules that are easy to break

- **Private routes** take `CurrentSession`, which checks the owner and, for changes, the CSRF
  token. The front end sends it as `csrfToken` to `api()`.
- **Public answers** are built one field at a time in `app/public/views.py`, so that private values
  cannot slip in. Use `public_id`, never a database or Lightroom identifier.
- **The static site** must not contain owner code or `/api/` and `/auth/` addresses.
  `app/export/checks.py` rejects a build that does, and any file it does not expect.
- **Logs and error messages** never contain tokens, stored values, query strings or personal data.
- **Lightroom** is only ever read, never changed.
- **Schema changes** need a new numbered migration in `backend/migrations/versions/`. Use
  `batch_alter_table` to alter or drop columns, because of SQLite.
- **Tests** never touch the network, `.env` or `data/`. Use the fakes in `backend/tests/`.

## Real data

`.env`, `certs/` and `data/` hold the owner's secrets and content. Do not read the secrets, and do
not change `data/` without being asked. `scripts/dev.sh`, `scripts/setup.sh` and `alembic upgrade`
migrate the real database.

Never run `scripts/publish.sh` or push to `gh-pages` unless the owner asks for that publish: it
makes photos and their locations public, and that is hard to take back.
