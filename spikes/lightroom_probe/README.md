# Lightroom probe

A throwaway test for the questions in `docs/requirements.md`, section 11.
It reads the Adobe credential from `~/projects/lightroom-browser/.env` and only reads from Lightroom.
Stop the Lightroom viewer first, because both use port 8443.

Set up (once), from this folder:

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

Run, then open the printed address and sign in:

```bash
.venv/bin/python probe.py
```

Later, to see whether the sign-in still works (repeat after 1, 7, 15 and 30 days):

```bash
.venv/bin/python probe.py --recheck
```

Results are appended to `results.md`. `--insecure` turns off certificate verification for calls to Adobe.

`.tokens.json` holds a refresh token that grants access to your Lightroom library. Delete it when testing is finished.

Question 5 (whether Adobe's terms allow public display) cannot be answered by a script.

Each `--recheck` uses the saved sign-in, which may extend its lifetime. To measure how long an
unused sign-in lasts, leave longer gaps between rechecks.

`bulk.py` checks that album listings include capture date and location, using the saved sign-in.
