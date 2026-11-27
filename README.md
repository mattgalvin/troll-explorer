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
