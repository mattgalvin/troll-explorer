"""Connecting an Adobe account and browsing the library. Owner only."""

import logging
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel

from app.auth.login import ATTEMPT_SECONDS
from app.auth.sessions import CurrentSession
from app.lightroom import oauth
from app.lightroom.errors import LightroomError, NotFound
from app.lightroom.library import Library, Node, Photo, Size

router = APIRouter(tags=["lightroom"])
logger = logging.getLogger(__name__)

STATE_COOKIE = "__Host-adobe"
IMAGE_CACHE_SECONDS = 600
NODES_PER_PAGE = 60
ROOT = "root"


def _library(request: Request) -> Library:
    library: Library = request.app.state.library
    return library


LibraryDep = Annotated[Library, Depends(_library)]


def lightroom_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, LightroomError)
    headers = {"Retry-After": str(error.retry_after)} if error.retry_after else None
    return JSONResponse(
        {"code": error.code, "detail": error.message}, status_code=error.status, headers=headers
    )


def _back(error: str | None = None) -> RedirectResponse:
    response = RedirectResponse(
        f"/lightroom?error={error}" if error else "/lightroom",
        status_code=status.HTTP_303_SEE_OTHER,
    )
    response.delete_cookie(STATE_COOKIE, secure=True, httponly=True, samesite="lax")
    return response


@router.get("/api/lightroom/connect")
def start_connection(request: Request, session: CurrentSession) -> RedirectResponse:
    settings = request.app.state.settings
    if not settings.lightroom_configured:
        return _back("not_configured")
    key, attempt = request.app.state.adobe_attempts.start()
    response = RedirectResponse(
        oauth.authorization_url(settings, attempt.state),
        status_code=status.HTTP_303_SEE_OTHER,
    )
    response.set_cookie(
        STATE_COOKIE, key, max_age=ATTEMPT_SECONDS, secure=True, httponly=True, samesite="lax"
    )
    return response


@router.get("/callback")
async def finish_connection(
    request: Request, session: CurrentSession, code: str = "", state: str = "", error: str = ""
) -> RedirectResponse:
    attempt = request.app.state.adobe_attempts.take(request.cookies.get(STATE_COOKIE, ""))
    if attempt is None or not secrets.compare_digest(state.encode(), attempt.state.encode()):
        logger.warning("Lightroom connection rejected: missing, expired or mismatched state")
        return _back("expired")
    if error or not code:
        return _back("cancelled")
    try:
        await request.app.state.connections.connect(session.user_id, code)
    except LightroomError as failure:
        logger.warning("Lightroom connection failed: %s", failure)
        return _back("failed")
    request.app.state.library.forget(session.user_id)
    logger.info("Lightroom connected")
    return _back()


class ConnectionState(BaseModel):
    configured: bool
    status: str  # disconnected, connected or lapsed


@router.get("/api/lightroom/connection")
def read_connection(request: Request, session: CurrentSession) -> ConnectionState:
    configured = request.app.state.settings.lightroom_configured
    return ConnectionState(
        configured=configured, status=request.app.state.connections.status(session.user_id)
    )


@router.delete("/api/lightroom/connection", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect(request: Request, session: CurrentSession, library: LibraryDep) -> None:
    await request.app.state.connections.disconnect(session.user_id)
    library.forget(session.user_id)


class Item(BaseModel):
    id: str
    name: str


class Folder(BaseModel):
    folder: Item | None  # null at the top of the library
    path: list[Item]  # ancestors, outermost first
    folders: list[Item]
    albums: list[Item]
    next_offset: int | None


def _ancestors(nodes: dict[str, Node], node: Node | None) -> list[Node]:
    found: list[Node] = []
    seen: set[str] = set()
    while node and node.parent_id in nodes and node.parent_id not in seen:
        node = nodes[node.parent_id]
        seen.add(node.id)
        found.insert(0, node)
    return found


@router.get("/api/lightroom/folders")
@router.get("/api/lightroom/folders/{folder_id}")
async def read_folder(
    request: Request,
    session: CurrentSession,
    library: LibraryDep,
    folder_id: str | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    refresh: bool = False,
) -> Folder:
    """Without an ID, the configured troll folder (or the top if there is none)."""
    nodes = await library.nodes(session.user_id, refresh)
    current: Node | None = None
    if folder_id is None:
        wanted = request.app.state.settings.lightroom_troll_folder.strip().casefold()
        matches = [n for n in nodes.values() if n.is_folder and n.name.strip().casefold() == wanted]
        current = min(matches, key=lambda n: n.id, default=None)
    elif folder_id != ROOT:
        current = nodes.get(folder_id)
        if current is None or not current.is_folder:
            raise NotFound()

    parent = current.id if current else None
    children = sorted(
        (
            n
            for n in nodes.values()
            # An item whose parent is not listed belongs at the top
            if (n.parent_id if n.parent_id in nodes else None) == parent
        ),
        key=lambda n: (not n.is_folder, n.name.casefold(), n.id),
    )
    shown = children[offset : offset + NODES_PER_PAGE]
    end = offset + NODES_PER_PAGE
    return Folder(
        folder=Item(id=current.id, name=current.name) if current else None,
        path=[Item(id=n.id, name=n.name) for n in _ancestors(nodes, current)],
        folders=[Item(id=n.id, name=n.name) for n in shown if n.is_folder],
        albums=[Item(id=n.id, name=n.name) for n in shown if not n.is_folder],
        next_offset=end if end < len(children) else None,
    )


class PhotoPage(BaseModel):
    album: Item
    folder_id: str | None
    photos: list[Photo]
    next_cursor: str | None


@router.get("/api/lightroom/albums/{album_id}/photos")
async def read_album(
    request: Request,
    session: CurrentSession,
    library: LibraryDep,
    album_id: str,
    cursor: str | None = None,
) -> PhotoPage:
    nodes = await library.nodes(session.user_id)
    album = nodes.get(album_id)
    if album is None or album.is_folder:
        album = (await library.nodes(session.user_id, refresh=True)).get(album_id)
    if album is None or album.is_folder:
        raise NotFound()
    photos, following = await library.photos(session.user_id, album_id, cursor)
    return PhotoPage(
        album=Item(id=album.id, name=album.name),
        folder_id=album.parent_id,
        photos=photos,
        next_cursor=following,
    )


@router.get(
    "/api/lightroom/assets/{asset_id}/{size}",
    response_class=Response,
)
async def read_image(
    session: CurrentSession, library: LibraryDep, asset_id: str, size: Size
) -> Response:
    data = await library.image(session.user_id, asset_id, size)
    return Response(
        data,
        media_type="image/jpeg",
        headers={
            "Cache-Control": f"private, max-age={IMAGE_CACHE_SECONDS}",
            "X-Content-Type-Options": "nosniff",
        },
    )
