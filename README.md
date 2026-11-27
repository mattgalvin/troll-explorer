# Troll Explorer

A personal web application for documenting visits to Thomas Dambo's trolls, using photos from
Adobe Lightroom. Unofficial, and not affiliated with the artist.

- [Requirements](docs/requirements.md)
- [Implementation plan](docs/implementation-plan.md)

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

## Run

```bash
scripts/dev.sh
```

Open <https://localhost:8443> and accept the warning about the self-signed certificate. The API
documentation is at <https://localhost:8443/api/docs>.

Port 8443 matches the registered Adobe redirect address. Stop anything else using it, such as the
Lightroom viewer.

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
