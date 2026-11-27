#!/usr/bin/env python3
"""
Throwaway probe answering the Lightroom questions in docs/requirements.md, section 11.

Reads the Adobe credential from the lightroom-browser .env file, runs the OAuth sign-in
on the registered localhost redirect address, then inspects the "Thomas Dambo Trolls"
albums. It only reads from Lightroom (GET requests), keeps images in memory, and never
prints tokens, secrets or coordinates.
"""

import argparse
import base64
import io
import json
import os
import re
import secrets
import ssl
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urljoin, urlparse

import requests
from dotenv import dotenv_values
from PIL import Image

HERE = Path(__file__).resolve().parent
DEFAULT_ENV = Path.home() / "projects" / "lightroom-browser" / ".env"
TOKEN_FILE = HERE / ".tokens.json"
RESULTS_FILE = HERE / "results.md"

AUTH_URL = "https://ims-na1.adobelogin.com/ims/authorize/v2"
TOKEN_URL = "https://ims-na1.adobelogin.com/ims/token/v3"
API_BASE = "https://lr.adobe.io/v2/"
SCOPE = "offline_access,AdobeID,lr_partner_rendition_apis,openid,lr_partner_apis"
RENDITIONS = ["thumbnail2x", "640", "1280", "2048", "2560", "fullsize"]
GEO_KEY = re.compile(r"gps|latitude|longitude|location", re.IGNORECASE)
TIMEOUT = 30


class ProbeError(Exception):
    pass


# --- Sign-in -----------------------------------------------------------------

def load_credentials(env_file):
    if not env_file.is_file():
        raise ProbeError(f"No .env file at {env_file}")
    values = dotenv_values(env_file)
    creds = {
        "client_id": values.get("ADOBE_CLIENT_ID"),
        "client_secret": values.get("ADOBE_CLIENT_SECRET"),
        "redirect_uri": values.get("ADOBE_REDIRECT_URI") or "https://localhost:8443/callback",
    }
    missing = [k for k, v in creds.items() if not v]
    if missing:
        raise ProbeError(f"Missing in {env_file}: {', '.join(missing)}")
    return creds


def wait_for_code(redirect_uri, state, timeout=300):
    """Serve the redirect address once over HTTPS and return the authorization code."""
    target = urlparse(redirect_uri)
    if target.scheme != "https" or target.hostname not in ("localhost", "127.0.0.1"):
        raise ProbeError("The redirect address must be https on localhost")
    result = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            url = urlparse(self.path)
            query = {k: v[0] for k, v in parse_qs(url.query).items()}
            if url.path != target.path or not secrets.compare_digest(
                    query.get("state", "").encode(), state.encode()):
                self.send_error(400)
                return
            result.update(query)
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"Sign-in received. You can close this tab and return to the terminal.")

        def log_message(self, *args):  # the request line contains the authorization code
            pass

    class Server(HTTPServer):
        def handle_error(self, request, client_address):  # e.g. browser rejecting the certificate
            pass

    with tempfile.TemporaryDirectory() as tmp:
        cert, key = os.path.join(tmp, "cert.pem"), os.path.join(tmp, "key.pem")
        subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
             "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
             "-keyout", key, "-out", cert],
            check=True, capture_output=True)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert, key)

    server = Server(("127.0.0.1", target.port or 443), Handler)
    # Handshake on first read, with a timeout, so an idle connection cannot block the server
    server.socket = context.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
    Handler.timeout = 10
    server.timeout = 1
    deadline = time.time() + timeout
    try:
        while not result and time.time() < deadline:
            server.handle_request()
    finally:
        server.server_close()
    if "error" in result:
        raise ProbeError(f"Adobe returned: {result['error']!r}")
    if "code" not in result:
        raise ProbeError("No sign-in received before the timeout")
    return result["code"]


def token_request(session, creds, data):
    response = session.post(
        TOKEN_URL, data=data, timeout=TIMEOUT, headers={"x-api-key": creds["client_id"]},
        auth=(creds["client_id"], creds["client_secret"]))
    if not response.ok:
        try:
            detail = response.json().get("error", "")
        except ValueError:
            detail = ""
        raise ProbeError(f"Token request failed: HTTP {response.status_code} {detail}")
    return response.json()


def seconds(expires_in):
    """Adobe reports expires_in in milliseconds on some flows and seconds on others."""
    value = float(expires_in)
    return value / 1000 if value > 10_000_000 else value


def save_tokens(refresh_token, first_issued):
    fd = os.open(TOKEN_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as handle:
        json.dump({"refresh_token": refresh_token, "first_issued": first_issued}, handle)
    os.chmod(TOKEN_FILE, 0o600)


# --- Lightroom API (read only) -----------------------------------------------

class Lightroom:
    def __init__(self, session, client_id, access_token):
        self.session = session
        self.headers = {"Authorization": f"Bearer {access_token}", "x-api-key": client_id}
        self.rate_headers = {}

    def get(self, url):
        url = urljoin(API_BASE, url)
        for _ in range(8):
            parsed = urlparse(url)
            if parsed.scheme != "https" or parsed.netloc != "lr.adobe.io":
                raise ProbeError(f"Refusing to send credentials to {parsed.netloc!r}")
            response = self.session.get(url, headers=self.headers, timeout=TIMEOUT, allow_redirects=False)
            self.rate_headers.update({k: v for k, v in response.headers.items()
                                      if "ratelimit" in k.lower() or k.lower() == "retry-after"})
            if response.status_code in (301, 302, 303, 307, 308):
                url = urljoin(url, response.headers.get("Location", ""))
            elif response.status_code == 429:
                time.sleep(min(int(response.headers.get("Retry-After", "5") or 5), 60))
            else:
                return response
        raise ProbeError("Too many redirects or rate-limit retries")

    def json(self, url):
        response = self.get(url)
        if not response.ok:
            raise ProbeError(f"HTTP {response.status_code} from {urlparse(urljoin(API_BASE, url)).path}")
        return json.loads(re.sub(r"^\s*while\s*\(\s*1\s*\)\s*\{\s*\}\s*", "", response.text))

    def pages(self, url, max_items=5000):
        count = 0
        while url:
            page = self.json(url)
            for item in page.get("resources", []):
                yield item
                count += 1
                if count >= max_items:
                    return
            href = page.get("links", {}).get("next", {}).get("href")
            url = urljoin(page.get("base", API_BASE), href) if href else None


# --- Analysis ----------------------------------------------------------------

def name_of(album):
    return album.get("payload", {}).get("name", "(unnamed)")


def albums_in_folder(albums, folder_name):
    """Return every album below the named folder, including those in sub-folders."""
    folders = [a for a in albums if name_of(a).strip().casefold() == folder_name.casefold()
               and a.get("subtype", "").endswith("_set")]
    if not folders:
        raise ProbeError(f"No folder named {folder_name!r} found")
    wanted = {f["id"] for f in folders}
    found = []
    grew = True
    while grew:
        grew = False
        for album in albums:
            parent = album.get("payload", {}).get("parent", {}).get("id")
            if parent in wanted and album["id"] not in wanted:
                wanted.add(album["id"])
                grew = True
                if not album.get("subtype", "").endswith("_set"):
                    found.append(album)
    return sorted(found, key=lambda a: name_of(a).casefold())


def geo_paths(node, prefix=""):
    """Paths of non-empty fields that look like location data. Values are not returned."""
    paths = set()
    if isinstance(node, dict):
        for key, value in node.items():
            path = f"{prefix}.{key}" if prefix else key
            if GEO_KEY.search(key) and value not in (None, "", {}, []):
                paths.add(path)
            paths |= geo_paths(value, path)
    elif isinstance(node, list):
        for value in node:
            paths |= geo_paths(value, f"{prefix}[]")
    return paths


def inspect_image(data):
    with Image.open(io.BytesIO(data)) as image:
        exif = image.getexif()
        info = {
            "width": image.width, "height": image.height, "kb": round(len(data) / 1024),
            "format": image.format,
            "exif_tags": len(exif) + len(exif.get_ifd(0x8769)),
            "exif_gps": bool(exif.get_ifd(0x8825)),
            "device_tags": any(tag in exif for tag in (0x010F, 0x0110))
                           or any(tag in exif.get_ifd(0x8769) for tag in (0xA431, 0xA435)),
            "xmp": b"http://ns.adobe.com/xap/1.0/" in data,
            "xmp_gps": b"GPSLatitude" in data,
        }
    return info


def probe_library(api, folder, max_assets, sample_count, report):
    catalog_id = api.json("catalog")["id"]
    base = f"catalogs/{catalog_id}"
    albums = list(api.pages(f"{base}/albums"))
    troll_albums = albums_in_folder(albums, folder)
    if not troll_albums:
        raise ProbeError(f"Folder {folder!r} contains no albums")

    report += ["", f"## Albums in \"{folder}\"", ""]
    report += [f"- {name_of(a)}" for a in troll_albums]

    asset_ids, checked_albums = [], []
    for album in troll_albums:
        if len(asset_ids) >= max_assets:
            break
        for entry in api.pages(f"{base}/albums/{album['id']}/assets?limit=100",
                               max_items=max_assets - len(asset_ids)):
            asset_id = entry.get("asset", {}).get("id")
            if asset_id and asset_id not in asset_ids:
                asset_ids.append(asset_id)
        checked_albums.append(name_of(album))
    if not asset_ids:
        raise ProbeError("No photos found in those albums")

    with_date, with_geo, paths, payload_keys, located = 0, 0, set(), set(), []
    for asset_id in asset_ids:
        payload = api.json(f"{base}/assets/{asset_id}").get("payload", {})
        payload_keys |= set(payload)
        date = payload.get("captureDate", "")
        with_date += bool(date) and not date.startswith("0000")
        found = geo_paths(payload)
        paths |= found
        with_geo += bool(found)
        if found:
            located.append(asset_id)

    report += [
        "", "## Metadata (question 1)", "",
        f"- Photos checked: {len(asset_ids)} from {len(checked_albums)} album(s)",
        f"- With a capture date: {with_date}",
        f"- With location-like fields: {with_geo}",
        f"- Location-like field paths: {', '.join(sorted(paths)) or 'none'}",
        f"- Payload keys seen: {', '.join(sorted(payload_keys))}",
    ]

    # Prefer photos with location data, so stripping from renditions can be judged
    samples = (located + [a for a in asset_ids if a not in located])[:sample_count]
    report += [
        "", "## Renditions (questions 2 and 4)", "",
        "| Photo | Source has location | Size | HTTP | Pixels | KB | EXIF tags | EXIF GPS | Device tags | XMP | XMP GPS |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for number, asset_id in enumerate(samples, 1):
        for size in RENDITIONS:
            response = api.get(f"{base}/assets/{asset_id}/renditions/{size}")
            row = [str(number), "yes" if asset_id in located else "no", size, str(response.status_code)]
            if response.status_code == 200:
                try:
                    i = inspect_image(response.content)
                    row += [f"{i['width']}x{i['height']}", str(i["kb"]), str(i["exif_tags"]),
                            *("yes" if i[k] else "no" for k in ("exif_gps", "device_tags", "xmp", "xmp_gps"))]
                except Exception as error:  # report and carry on with the other sizes
                    row += [f"unreadable ({type(error).__name__})"]
            row += ["-"] * (11 - len(row))
            report.append("| " + " | ".join(row) + " |")
    report += ["", f"Rate-limit headers seen: {api.rate_headers or 'none'}"]


# --- Main --------------------------------------------------------------------

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    parser.add_argument("--env-file", type=Path, default=DEFAULT_ENV)
    parser.add_argument("--folder", default="Thomas Dambo Trolls")
    parser.add_argument("--max-assets", type=int, default=50)
    parser.add_argument("--samples", type=int, default=3, help="photos whose renditions are fetched")
    parser.add_argument("--recheck", action="store_true",
                        help="only test whether the saved sign-in still works")
    parser.add_argument("--insecure", action="store_true",
                        help="disable certificate verification for calls to Adobe")
    args = parser.parse_args(argv)

    session = requests.Session()
    if args.insecure:
        requests.packages.urllib3.disable_warnings()
        session.verify = False

    creds = load_credentials(args.env_file)
    now = time.strftime("%Y-%m-%d %H:%M %Z")
    report = ["", f"# Lightroom probe, {now}", "",
              f"- Certificate verification for Adobe calls: {'OFF' if args.insecure else 'on'}"]

    if args.recheck:
        if not TOKEN_FILE.is_file():
            raise ProbeError("No saved sign-in. Run without --recheck first.")
        saved = json.loads(TOKEN_FILE.read_text())
        age = (time.time() - saved["first_issued"]) / 86400
        try:
            tokens = token_request(session, creds, {
                "grant_type": "refresh_token", "refresh_token": saved["refresh_token"]})
        except ProbeError as error:
            report.append(f"- Recheck after {age:.1f} days: FAILED ({error})")
            write_report(report)
            raise
        save_tokens(tokens.get("refresh_token") or saved["refresh_token"], saved["first_issued"])
        Lightroom(session, creds["client_id"], tokens["access_token"]).json("catalog")
        report.append(f"- Recheck after {age:.1f} days: sign-in still works")
        write_report(report)
        return

    state = secrets.token_urlsafe(32)
    url = AUTH_URL + "?" + urlencode({
        "client_id": creds["client_id"], "redirect_uri": creds["redirect_uri"],
        "response_type": "code", "scope": SCOPE, "state": state})
    print("\nOpen this address in your browser and sign in to Adobe:\n")
    print(url)
    print("\nYour browser will warn about the localhost certificate. Accept it to continue.")
    print("Waiting up to 5 minutes...\n", flush=True)
    code = wait_for_code(creds["redirect_uri"], state)
    tokens = token_request(session, creds, {
        "grant_type": "authorization_code", "code": code, "redirect_uri": creds["redirect_uri"]})

    report += ["", "## Sign-in (question 3)", "",
               f"- Access token lifetime: {seconds(tokens.get('expires_in', 0)) / 3600:.1f} hours",
               f"- Refresh token issued: {'yes' if tokens.get('refresh_token') else 'NO'}"]
    if tokens.get("refresh_token"):
        issued = time.time()
        save_tokens(tokens["refresh_token"], issued)
        refreshed = token_request(session, creds, {
            "grant_type": "refresh_token", "refresh_token": tokens["refresh_token"]})
        new = refreshed.get("refresh_token")
        report += ["- Immediate refresh: works",
                   f"- Refresh token replaced on refresh: {'yes' if new and new != tokens['refresh_token'] else 'no'}"]
        if refreshed.get("refresh_token_expires_in"):
            report.append(f"- Reported refresh lifetime: "
                          f"{seconds(refreshed['refresh_token_expires_in']) / 86400:.1f} days")
        save_tokens(new or tokens["refresh_token"], issued)
        tokens = refreshed

    api = Lightroom(session, creds["client_id"], tokens["access_token"])
    try:
        probe_library(api, args.folder, args.max_assets, args.samples, report)
    finally:
        write_report(report)  # keep whatever was learned, even after a failure


def write_report(report):
    text = "\n".join(report) + "\n"
    with RESULTS_FILE.open("a", encoding="utf-8") as handle:
        handle.write(text)
    print(text)
    print(f"Saved to {RESULTS_FILE}")


if __name__ == "__main__":
    try:
        main()
    except ProbeError as error:
        sys.exit(f"Probe failed: {error}")
    except requests.exceptions.SSLError as error:
        sys.exit(f"Certificate verification failed: {error}\nRun again with --insecure to skip it.")
    except requests.RequestException as error:
        sys.exit(f"Network error: {type(error).__name__}")
    except OSError as error:
        sys.exit(f"{error}\nIs the Lightroom viewer still using port 8443?")
