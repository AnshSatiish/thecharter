"""Upload validation: size limits and file-type checks on the actual bytes.

The client's filename and Content-Type are never trusted to decide what a file is.
"""
from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings
from app.text.pdf import extract_pdf_text

MB = 1024 * 1024


def read_limited(upload: UploadFile, max_mb: int) -> bytes:
    """Read an upload fully, refusing empty files and anything over `max_mb`."""
    data = upload.file.read(max_mb * MB + 1)
    if len(data) > max_mb * MB:
        raise HTTPException(413, f"{upload.filename}: larger than {max_mb} MB")
    if not data:
        raise HTTPException(422, f"{upload.filename}: empty file")
    return data


def image_extension(data: bytes) -> str | None:
    """Extension for JPEG, PNG or WebP content, judged by magic bytes; None for anything else."""
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return None


def pdf_start(data: bytes) -> int | None:
    """Where the %PDF- header is. PDF readers accept it anywhere in the first 1024 bytes, so this does too:
    some real files have bytes before it (two of the partner's theses start with a saved HTTP response header)."""
    i = data.find(b"%PDF-", 0, 1024)
    return None if i < 0 else i


def is_pdf(data: bytes) -> bool:
    return pdf_start(data) is not None


def read_pdf(upload: UploadFile) -> tuple[bytes, str, int]:
    """Validate an uploaded PDF and return (bytes, extracted text, pages).

    Bytes before the header are dropped, so the stored file starts with %PDF- (which also puts the PDF's internal
    offsets back where they belong). The file must still parse as a PDF to be accepted.
    """
    data = read_limited(upload, get_settings().max_pdf_mb)
    start = pdf_start(data)
    if start is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only PDF files are accepted")
    data = data[start:]
    try:
        text, pages = extract_pdf_text(data)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return data, text, pages
