"""The partner's December 2026 documents (backend/data/partner): reading them, shared by the loader and the evaluation.

Nothing here writes text of its own. Descriptions, abstracts and captions are cut out of the partner's files:
  theses        the author's English abstract (where it starts is given in manifest.json; it ends at the next heading)
                and the body (everything after the front matter: abstracts, résumé, contents, lists of figures)
  photo series  the photographer's story text and his caption for each photograph
"""
import html
import json
import re
import zipfile
from functools import lru_cache
from pathlib import Path

from app.core.config import BACKEND_ROOT
from app.text.normalize import split_sentences
from app.text.pdf import extract_pdf_text

PARTNER = BACKEND_ROOT / "data" / "partner"
MANIFEST = PARTNER / "manifest.json"
ABSTRACT_MAX_WORDS = 700
# What follows an abstract on a thesis's front pages.
_ABSTRACT_END = re.compile(
    r"\b(?:R[ée]sum[ée]|RÉSUMÉ|RESUME|Acknowledg|ACKNOWLEDG|Remerciements|Table of Contents|TABLE OF CONTENTS|"
    r"Table des mati[èe]res|Contents\b|CONTENTS\b|Key ?words\s*:|Keywords|Mots[- ]cl[ée]s|Preface\b|PREFACE|"
    r"Dedicat|DEDICAT|List of (?:Figures|Tables|Illustrations)|Cette th[èe]se|Les Haudenosaunee|Glossary\b)"
)


def manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def unwrap(text: str) -> str:
    """Join lines broken by the PDF layout, including words hyphenated at a line end."""
    text = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", text)
    return " ".join(text.split())


@lru_cache(maxsize=32)
def pdf_text(relative: str) -> tuple[str, int]:
    """The text the application extracts from a PDF (app.text.pdf), and its page count.

    Reading a long thesis takes a minute or more, so the result is kept in data/partner/.text-cache (git-ignored,
    like the files) and read again only if the PDF changes.
    """
    path = PARTNER / relative
    stat = path.stat()
    cached = PARTNER / ".text-cache" / (relative.replace("/", "__") + ".json")
    if cached.exists():
        entry = json.loads(cached.read_text(encoding="utf-8"))
        if entry["size"] == stat.st_size and entry["mtime"] == int(stat.st_mtime):
            return entry["text"], entry["pages"]
    data = path.read_bytes()
    start = data.find(b"%PDF-", 0, 1024)
    text, pages = extract_pdf_text(data[max(start, 0):])
    cached.parent.mkdir(exist_ok=True)
    cached.write_text(json.dumps({"size": stat.st_size, "mtime": int(stat.st_mtime), "pages": pages, "text": text},
                                 ensure_ascii=False), encoding="utf-8")
    return text, pages


def docx_text(path: Path) -> str:
    """Paragraph text of a .docx file (no extra dependency: it is a zip of XML)."""
    xml = zipfile.ZipFile(path).read("word/document.xml").decode("utf-8")
    paragraphs = []
    for p in re.findall(r"<w:p[ >].*?</w:p>", xml, re.S):
        t = html.unescape("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", p, re.S)))
        t = t.replace("​", "").replace("\xa0", " ").strip()
        if t:
            paragraphs.append(t)
    return "\n".join(paragraphs)


def thesis_parts(spec: dict) -> tuple[str, str, int]:
    """(the author's English abstract, the body after the front matter, the position where the body starts)."""
    text, _ = pdf_text(spec["file"])
    flat = unwrap(text)
    marker = " ".join(spec["abstract_starts"].split())
    start = flat.find(marker)
    if start < 0:
        raise ValueError(f"{spec['file']}: abstract start not found: {marker!r}")
    if spec.get("abstract_ends"):
        # Where the English abstract runs straight into its French translation with no heading between them.
        stop = flat.find(spec["abstract_ends"], start)
        if stop < 0:
            raise ValueError(f"{spec['file']}: abstract end not found: {spec['abstract_ends']!r}")
        end = stop + len(spec["abstract_ends"])
    else:
        end_match = _ABSTRACT_END.search(flat, start + len(marker))
        end = end_match.start() if end_match else len(flat)
    words = flat[start:end].split()
    abstract = " ".join(words[:ABSTRACT_MAX_WORDS])
    abstract = re.sub(r"\s+(?:[ivxlc]{1,5}|\d{1,3})\s*$", "", abstract)  # a page number left at the end

    # The body is the text from the first words of the introduction (manifest: body_starts) to the end, so the
    # front matter is left out: the abstract, its French translation, acknowledgements and the table of contents.
    body_start = flat.find(spec["body_starts"], end)
    if body_start < 0:
        raise ValueError(f"{spec['file']}: body start not found: {spec['body_starts']!r}")
    return abstract, flat[body_start:], body_start


def first_sentences(text: str, max_chars: int = 520) -> str:
    """The opening sentences of a text, whole sentences only, about `max_chars` long."""
    out = []
    for s in split_sentences(text):
        if out and len(" ".join(out + [s])) > max_chars:
            break
        out.append(s)
    return " ".join(out)


def photo_series(spec: dict) -> tuple[str, list[tuple[str, str]]]:
    """(the story description, [(photo file name, caption)]) from the photographer's own file."""
    folder = PARTNER / spec["folder"]
    source = folder / spec["text_file"]
    text = docx_text(source) if source.suffix == ".docx" else pdf_text(f"{spec['folder']}/{spec['text_file']}")[0]
    if spec.get("text_ends") and spec["text_ends"] in text:
        text = text[: text.index(spec["text_ends"])]
    head, _, captions_part = text.partition("Captions")
    head = re.sub(r"(?i)^\s*" + re.escape(spec["title"]) + r"\s*", "", head.strip())
    head = re.sub(r"(?i)^\s*story description\s*", "", head)
    description = unwrap(head)

    marker = re.compile(spec["caption_marker"])
    hits = list(marker.finditer(captions_part))
    photos = []
    for i, m in enumerate(hits):
        stop = hits[i + 1].start() if i + 1 < len(hits) else len(captions_part)
        caption = unwrap(captions_part[m.end(): stop])
        photos.append((spec["photo_name"].format(key=m.group(1)), caption))
    return description, photos
