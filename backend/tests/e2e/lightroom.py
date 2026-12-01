"""The Lightroom library the end-to-end tests browse: one folder of albums, with three photos."""

from pathlib import Path
from typing import Any

import httpx
import respx

from tests.lightroom_fakes import API, asset, lr, node

PICTURES = Path(__file__).parent / "pictures"
CATALOG = "e2ecatalog000001"
# Album ID to name. Every album holds the same photos.
ALBUMS = {
    "e2ealbum00000001": "Little Sallie",
    "e2ealbum00000002": "Big Pete",
    "e2ealbum00000003": "Mother Strong Tail",
    "e2ealbum00000004": "Daddy Bird Eye",
}
# Asset ID to the picture it shows, with its size and where it was taken
PHOTOS = {
    "e2easset00000001": ("wide", 640, 427, 55.6761, 12.5683),
    "e2easset00000002": ("tall", 427, 640, 55.6771, 12.5693),
    "e2easset00000003": ("view", 640, 427, 55.6781, 12.5703),
}


def _assets() -> list[dict[str, Any]]:
    return [
        asset(
            asset_id,
            captureDate=f"2026-05-0{number}T10:00:00",
            location={"latitude": latitude, "longitude": longitude},
            importSource={"originalWidth": width, "originalHeight": height},
        )
        for number, (asset_id, (_, width, height, latitude, longitude)) in enumerate(
            PHOTOS.items(), start=1
        )
    ]


def _rendition(request: httpx.Request, asset_id: str) -> httpx.Response:
    # Made-up photos in quantity all show the same picture
    name = PHOTOS[asset_id][0] if asset_id in PHOTOS else "wide"
    return httpx.Response(200, content=(PICTURES / f"{name}.jpg").read_bytes())


def fake_lightroom(router: respx.MockRouter) -> None:
    """Answer every call the scenario makes. Any other outside call is refused."""
    base = f"{API}/catalogs/{CATALOG}"
    router.get(f"{API}/catalog").mock(return_value=lr({"id": CATALOG}))
    router.get(f"{base}/albums").mock(
        return_value=lr(
            {
                "resources": [
                    node("e2efolder0000001", "Thomas Dambo Trolls", "collection_set"),
                    *(
                        node(album, name, "collection", "e2efolder0000001")
                        for album, name in ALBUMS.items()
                    ),
                ]
            }
        )
    )
    router.get(url__regex=rf"{base}/albums/({'|'.join(ALBUMS)})/assets\?").mock(
        return_value=lr({"resources": _assets()})
    )
    router.get(url__regex=rf"{base}/assets/(?P<asset_id>e2easset\d+)/renditions/\w+").mock(
        side_effect=_rendition
    )
