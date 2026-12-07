"""PDF text extraction with pypdf."""
import base64
import hashlib
import io

from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_EXTRACTED_IMAGES = 8
MAX_IMAGE_ATTEMPTS = 64
MAX_IMAGE_BYTES = 4 * 1024 * 1024
MAX_TOTAL_IMAGE_BYTES = 12 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000


def extract_pdf_text(data: bytes) -> tuple[str, int]:
    """Return (text, page count). Scanned PDFs with no text layer give ("", pages).

    Raises ValueError when the bytes are not a readable PDF.
    """
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ValueError("PDF is password protected")
        pages = len(reader.pages)
        parts = []
        for page in reader.pages:
            try:
                parts.append(page.extract_text() or "")
            except Exception:  # one unreadable page should not lose the rest
                parts.append("")
    except ValueError:
        raise
    except Exception as exc:  # pypdf raises several unrelated types on corrupt files
        raise ValueError(f"Unreadable PDF: {exc}") from exc
    text = "\n\n".join(p.strip() for p in parts if p.strip())
    return text.replace("\x00", ""), pages


def extract_pdf_images(data: bytes) -> tuple[list[dict[str, str | int]], int, bool]:
    """Return up to eight unique, web-ready embedded images and extraction-limit metadata."""
    from PIL import Image

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted and not reader.decrypt(""):
        raise ValueError("PDF is password protected")

    candidates: list[dict[str, str | int]] = []
    seen: set[bytes] = set()
    skipped = 0
    attempts = 0
    total_bytes = 0
    truncated = False

    for page_number, page in enumerate(reader.pages, start=1):
        try:
            page_images = page.images
            for image_index in range(len(page_images)):
                if attempts >= MAX_IMAGE_ATTEMPTS or len(candidates) >= MAX_EXTRACTED_IMAGES:
                    truncated = True
                    break
                attempts += 1
                image_number = image_index + 1
                try:
                    pdf_image = page_images[image_index]
                    source = pdf_image.image
                    if source is None or source.width * source.height > MAX_IMAGE_PIXELS:
                        skipped += 1
                        continue
                    image = source.copy()
                    if "A" in image.getbands():
                        rgba = image.convert("RGBA")
                        background = Image.new("RGB", rgba.size, "white")
                        background.paste(rgba, mask=rgba.getchannel("A"))
                        image = background
                    else:
                        image = image.convert("RGB")
                    image.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
                    output = io.BytesIO()
                    image.save(output, format="JPEG", quality=88, optimize=True)
                    image_data = output.getvalue()
                except (OSError, ValueError, PdfReadError, Image.DecompressionBombError):
                    skipped += 1
                    continue

                digest = hashlib.sha256(image_data).digest()
                if digest in seen:
                    skipped += 1
                    continue
                if len(image_data) > MAX_IMAGE_BYTES or total_bytes + len(image_data) > MAX_TOTAL_IMAGE_BYTES:
                    skipped += 1
                    truncated = True
                    break

                seen.add(digest)
                total_bytes += len(image_data)
                candidates.append(
                    {
                        "filename": f"pdf-page-{page_number}-image-{image_number}.jpg",
                        "page": page_number,
                        "data_url": f"data:image/jpeg;base64,{base64.b64encode(image_data).decode('ascii')}",
                    }
                )
        except (OSError, ValueError, PdfReadError, Image.DecompressionBombError):
            skipped += 1
        if truncated:
            break

    return candidates, skipped, truncated
