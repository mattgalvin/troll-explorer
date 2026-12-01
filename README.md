# Troll Explorer

A personal web application for documenting visits to Thomas Dambo's trolls, using photos from
Adobe Lightroom. Unofficial, and not affiliated with the artist.

- [Requirements](docs/requirements.md): what the application does
- [Plans](docs/README.md): how each round of work was designed, and the document conventions

## Set up

You need Linux (including WSL), `openssl`, [uv](https://docs.astral.sh/uv/) 0.13 or later and
[Node.js](https://nodejs.org/) 26 (see `frontend/.nvmrc`). uv uses Python 3.13 and downloads it if
needed.

```bash
scripts/setup.sh
```

This creates `.env`, installs the locked dependencies, creates a local certificate and prepares the
database.

## Google sign-in

Only one Google account can sign in. To set it up:

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), configure the
   consent screen if asked. While it is in testing, add your account as a test user.
2. Create an **OAuth client ID** of type **Web application**.
3. Add the authorised redirect URI `https://localhost:8443/auth/google/callback`.
4. In `.env`, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OWNER_EMAIL`.
5. Restart the application.

If you already have an `.env`, add these three lines to it.

## Adobe Lightroom

1. In the [Adobe Developer Console](https://developer.adobe.com/console), use a project with the
   Lightroom API and an **OAuth Web App** credential whose redirect URI is
   `https://localhost:8443/callback`.
2. In `.env`, set `ADOBE_CLIENT_ID` and `ADOBE_CLIENT_SECRET`.
3. Create a key and set it as `TOKEN_ENCRYPTION_KEY`:

   ```bash
   (cd backend && uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())")
   ```

4. Restart, sign in, open **Manage → Lightroom** and choose **Connect Lightroom**.

Disconnecting deletes the stored tokens. Nothing in the Lightroom library is ever changed, and no
images are saved by the application.

## Run

```bash
scripts/dev.sh
```

Open <https://localhost:8443> and accept the warning about the self-signed certificate. The API
description is at <https://localhost:8443/api/openapi.json>. For an interactive page at
<https://localhost:8443/api/docs>, set `API_DOCS=true` in `.env`; that page loads scripts from a
public CDN, which then run with your signed-in access.

Port 8443 matches the registered Adobe redirect address. Stop anything else using it, such as the
Lightroom viewer.

## Public pages

The gallery (`/`), visit pages and the public map (`/gallery/map`) need no sign-in and show only
published visits. Publish a visit from its troll page, editing page or preview. While the
application runs locally, nobody else on the internet can reach these pages; the website is the
[static site](#static-site) below.

## Static site

The public pages are published to GitHub Pages as static files, at
`https://<your GitHub name>.github.io/troll-explorer/`.

Publishing a visit in the application only includes it in the next site publish. Edits,
unpublishing and a new troll order also reach the website only then.

### Preview

```bash
scripts/build-site.sh --preview
```

Then open <http://localhost:4173/troll-explorer/>. Nothing leaves your computer.

### Publish

```bash
scripts/publish.sh
```

This builds the site, lists the visits and photos that will change, and asks you to type `yes`.
It then replaces the `gh-pages` branch with a single new commit and pushes it. Your checked-out
branch and files are not touched. GitHub takes a few minutes to update the website, and browsers
may show the earlier version for about 10 minutes.

**Published content is hard to take back.** Anyone can copy the site, including where photos were
taken, and GitHub may keep removed files retrievable for some time.

The first time, check that **Settings → Pages** in the GitHub repository deploys from the
`gh-pages` branch, folder `/ (root)`. The branch is generated: never edit or merge it.

### Options

Both scripts accept:

- `--refresh-images`: fetch every photo from Lightroom again. Needed after editing or deleting
  photos in Lightroom, because otherwise only photos not fetched before are fetched.
- `--allow-empty`: build with nothing published.

The site is built in `data/site/` and checked for private values and photo metadata. To serve it
under another path, set `SITE_BASE`, for example `SITE_BASE=/`.

To take the website down, delete the `gh-pages` branch on GitHub.

## Check

The checks end with browser tests, which need Chromium and its Linux libraries. Install them once,
and again after updating Playwright:

```bash
cd frontend && npx playwright install chromium
```

```bash
cd frontend && sudo env "PATH=$PATH" npx playwright install-deps chromium
```

Then run everything:

```bash
scripts/check.sh
```

The browser tests (`frontend/e2e/`) add, publish and withdraw a troll, and check each page against
automated accessibility rules, in light and dark, on narrow screens and with the keyboard. They run
the application on a temporary database with a fake Lightroom (`backend/tests/e2e/`), on ports 4600
and 4601, and use none of your data or accounts. To run them alone after building the front end:

```bash
cd frontend && npm run test:e2e
```

They run in Chromium. To run them in Firefox and WebKit too, install those once (as above, naming
`firefox webkit`), then:

```bash
cd frontend && npm run test:browsers
```

To measure speed with 200 trolls of 10 photos each, including public pages on a simulated 4G
connection, build the front end and run the following. It takes about five minutes and prints a
`RESULT` line for each measurement.

```bash
cd frontend && npm run test:performance
```

## Layout

| Folder | Contents |
|---|---|
| `backend/` | FastAPI application, database migrations and tests |
| `frontend/` | React application (TypeScript, Vite, Mantine) |
| `scripts/` | Set-up, run and check commands |
| `docs/` | Requirements and plans |
| `spikes/` | Throwaway investigations |

## Secrets

`.env`, certificates, databases and token files are ignored by git. Keep it that way.
