# Troll Explorer

A personal web application for documenting visits to Thomas Dambo's trolls, using photos from
Adobe Lightroom. Unofficial, and not affiliated with the artist.

- [Requirements](docs/requirements.md)
- [Implementation plan](docs/implementation-plan.md)
- [Static site plan](docs/static-site-plan.md): publishing the public pages to GitHub Pages
- [Deployment plan](docs/deployment-plan.md): packaging and hardening, deferred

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

4. Restart, sign in, open **Lightroom** and choose **Connect Lightroom**.

Disconnecting deletes the stored tokens. Nothing in the Lightroom library is ever changed, and no
images are saved by the application.

## Run

```bash
scripts/dev.sh
```

Open <https://localhost:8443> and accept the warning about the self-signed certificate. The API
documentation is at <https://localhost:8443/api/docs>.

Port 8443 matches the registered Adobe redirect address. Stop anything else using it, such as the
Lightroom viewer.

## Public pages

The gallery (`/`), visit pages and the public map (`/gallery/map`) need no sign-in and show only
published visits. Publish a visit from its troll page, editing page or preview. While the
application runs locally, nobody else on the internet can reach it.

## Static site

Build the public pages as static files and look at them locally:

```bash
scripts/build-site.sh --preview
```

Then open <http://localhost:4173/troll-explorer/>. Publishing to GitHub Pages is not available
yet.

The script writes the published visits and copies of their photos to `data/site/`, adds the
pages, and checks the result for private values and photo metadata. Only photos not fetched
before come from Lightroom. Add `--refresh-images` to fetch them all again after editing or
deleting photos in Lightroom, or `--allow-empty` to build with nothing published. To serve the
site under another path, set `SITE_BASE`, for example `SITE_BASE=/`.

## Check

```bash
scripts/check.sh
```

## Layout

| Folder | Contents |
|---|---|
| `backend/` | FastAPI application, database migrations and tests |
| `frontend/` | React application (TypeScript, Vite, Mantine) |
| `scripts/` | Set-up, run and check commands |
| `docs/` | Requirements and plan |
| `spikes/` | Throwaway investigations |

## Secrets

`.env`, certificates, databases and token files are ignored by git. Keep it that way.
