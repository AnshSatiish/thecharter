"""Load the partner's December 2026 documents into the database: `python -m app.scripts.load_partner`.

Run from backend/api/ after `python -m app.scripts.fetch_partner`. Projects 101-119 are upserted by id:
  101-117  one project per thesis, with the PDF attached as a document (text and keywords extracted as on upload)
  118-119  Fabrice Mbonankira's photo series, the photographs resized to 1920 px with his own captions

No language model is used and nothing is written here: titles, authors and places come from the title pages
(manifest.json), descriptions are the opening sentences of each author's own English abstract or the
photographer's own story text. Projects arrive unverified, like any upload, until a curator checks them.

Running it again replaces these projects' files and documents, so it can be repeated safely. Files are stored
directly, so the 74 MB thesis is not refused by the 50 MB upload limit.
"""
import datetime as dt
import io
from pathlib import PurePosixPath

from PIL import Image, ImageOps
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.ai.keywords import extract_keywords
from app.db.init_db import init_db
from app.db.models import Document, Project
from app.scripts.partner_data import PARTNER, first_sentences, manifest, pdf_text, photo_series, thesis_parts
from app.services.authors import get_or_create_author
from app.services.files.storage import URL_PREFIX, LocalStorage, get_storage
from app.services.search.indexing import reindex_project

PHOTO_MAX_PX = 1920


def _clear_files(db: Session, storage: LocalStorage, project: Project) -> None:
    """Remove the files and documents a previous run attached, so a re-run does not duplicate them."""
    for document in list(project.documents):
        storage.delete(document.path)
        db.delete(document)
    for url in project.images or []:
        if url.startswith(URL_PREFIX + "/"):
            storage.delete(url[len(URL_PREFIX) + 1:])
    project.images, project.captions = [], []


def _project(db: Session, storage: LocalStorage, spec: dict, description: str, category: str) -> Project:
    affiliation = spec.get("affiliation")
    author = get_or_create_author(
        db, spec["author"], role="academic" if affiliation else "journalist", affiliation=affiliation
    )
    project = db.get(Project, spec["id"])
    if project is None:
        project = Project(id=spec["id"], verified=False)
        db.add(project)
    else:
        _clear_files(db, storage, project)
    project.title = spec["title"]
    project.description = description
    project.category = spec.get("category", category)
    project.location_name = spec["location_name"]
    project.lat, project.lng = spec["lat"], spec["lng"]
    project.date = dt.date.fromisoformat(spec["date"])
    project.keywords = list(spec.get("keywords") or [])
    project.sdgs = project.sdgs or []
    project.original_language = spec.get("language", "en")
    project.author = author
    db.flush()
    return project


def _attach_pdf(db: Session, storage: LocalStorage, project: Project, relative: str, title: str) -> Document:
    data = (PARTNER / relative).read_bytes()
    data = data[max(data.find(b"%PDF-", 0, 1024), 0):]  # as the upload endpoint stores it
    text, pages = pdf_text(relative)
    filename = PurePosixPath(relative).name
    path = storage.save(data, f"projects/{project.id}/documents", filename)
    document = Document(
        project=project, title=title, filename=filename, path=path, size_bytes=len(data),
        pages=pages, text=text, keywords=extract_keywords(text),
    )
    db.add(document)
    return document


def _photo(data: bytes) -> bytes:
    """The photograph turned upright and resized so its long side is at most PHOTO_MAX_PX, as JPEG."""
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    image.thumbnail((PHOTO_MAX_PX, PHOTO_MAX_PX), Image.LANCZOS)
    out = io.BytesIO()
    image.save(out, "JPEG", quality=85, optimize=True, progressive=True)
    return out.getvalue()


def load(db: Session, storage: LocalStorage) -> list[int]:
    data = manifest()
    loaded = []
    for spec in data["theses"]:
        abstract, _, _ = thesis_parts(spec)
        project = _project(db, storage, spec, first_sentences(abstract), "anthropology")
        _attach_pdf(db, storage, project, spec["file"], spec["title"])
        db.commit()
        reindex_project(db, project.id)
        loaded.append(project.id)
        print(f"{project.id}  {spec['title'][:70]}")

    for spec in data["photo_series"]:
        description, photos = photo_series(spec)
        project = _project(db, storage, spec, description, spec["category"])
        images, captions = [], []
        for name, caption in photos:
            stored = storage.save(_photo((PARTNER / spec["folder"] / name).read_bytes()), f"projects/{project.id}/images", name)
            images.append(storage.url(stored))
            captions.append(caption)
        project.images, project.captions = images, captions
        if spec.get("document"):
            _attach_pdf(db, storage, project, f"{spec['folder']}/{spec['document']}", spec["title"])
        db.commit()
        reindex_project(db, project.id)
        loaded.append(project.id)
        print(f"{project.id}  {spec['title']} ({len(images)} photographs)")
    return loaded


def main() -> None:
    from app.db.session import engine

    init_db(engine)
    with Session(engine) as db:
        ids = load(db, get_storage())
        if engine.dialect.name == "postgresql":
            # Explicit ids bypass the sequences; move them past these so later uploads don't collide.
            for table in ("projects", "authors", "documents"):
                db.execute(text(f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), COALESCE((SELECT MAX(id) FROM {table}), 1))"))
            db.commit()
    print(f"Loaded {len(ids)} partner projects into {engine.dialect.name}.")


if __name__ == "__main__":
    main()
