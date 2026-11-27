#!/usr/bin/env python3
"""
Can album listings return capture date and location in bulk?

Uses the sign-in saved by probe.py. Read only; prints counts and field names, never values
of tokens or coordinates.
"""

import json
import time

import requests

import probe


def main():
    creds = probe.load_credentials(probe.DEFAULT_ENV)
    session = requests.Session()
    saved = json.loads(probe.TOKEN_FILE.read_text())
    tokens = probe.token_request(session, creds, {
        "grant_type": "refresh_token", "refresh_token": saved["refresh_token"]})
    probe.save_tokens(tokens.get("refresh_token") or saved["refresh_token"], saved["first_issued"])
    age = (time.time() - saved["first_issued"]) / 86400
    print(f"Saved sign-in still works after {age:.1f} days")

    api = probe.Lightroom(session, creds["client_id"], tokens["access_token"])
    base = f"catalogs/{api.json('catalog')['id']}"
    albums = list(api.pages(f"{base}/albums"))
    subtypes = {}
    for album in albums:
        subtypes[album.get("subtype")] = subtypes.get(album.get("subtype"), 0) + 1
    print(f"Albums and folders: {len(albums)} {subtypes}")
    print(f"Items with a parent: {sum('parent' in a.get('payload', {}) for a in albums)}")

    first = api.json(f"{base}/albums?limit=5")
    print(f"Album paging: {len(first.get('resources', []))} returned, "
          f"next link: {'next' in first.get('links', {})}")
    sets = [a for a in albums if a.get("subtype", "").endswith("_set")]
    if sets:
        filtered = api.get(f"{base}/albums?subtype=collection_set")
        print(f"Filter by subtype: HTTP {filtered.status_code}")

    for album in probe.albums_in_folder(albums, "Thomas Dambo Trolls"):
        url = f"{base}/albums/{album['id']}/assets?embed=asset&limit=500"
        pages, items = 0, []
        started = time.time()
        while url:
            page = api.json(url)
            pages += 1
            items += page.get("resources", [])
            href = page.get("links", {}).get("next", {}).get("href")
            url = probe.urljoin(page.get("base", probe.API_BASE), href) if href else None
        payloads = [i.get("asset", {}).get("payload", {}) for i in items]
        located = sum(
            all(isinstance(p.get("location", {}).get(k), (int, float))
                for k in ("latitude", "longitude")) for p in payloads)
        subtypes = sorted({i.get("asset", {}).get("subtype") for i in items}, key=str)
        print(f"{probe.name_of(album)}: {len(items)} items in {pages} page(s), "
              f"{time.time() - started:.1f}s; capture date {sum('captureDate' in p for p in payloads)}, "
              f"numeric location {located}, dimensions "
              f"{sum('originalWidth' in p.get('importSource', {}) for p in payloads)}; types {subtypes}")


if __name__ == "__main__":
    main()
