"""PDF text extraction (app/text/pdf.py)."""
from base64 import b64decode
from io import BytesIO

from PIL import Image

from app.text.pdf import extract_pdf_images, extract_pdf_text
from tests.conftest import make_pdf


def test_extract_pdf_text():
    text, pages = extract_pdf_text(make_pdf(["Glaciers retreat in Patagonia.", "Second page here."]))
    assert pages == 2
    assert "Glaciers retreat in Patagonia." in text and "Second page here." in text


def test_extract_pdf_without_text_layer():
    assert extract_pdf_text(make_pdf([""])) == ("", 1)


def test_extract_pdf_images_returns_previewable_jpegs_and_respects_limits():
    colors = ("red", "green", "blue", "yellow", "purple", "orange", "black", "white", "gray")
    pages = [Image.new("RGB", (16, 12), color) for color in colors]
    pdf = BytesIO()
    pages[0].save(pdf, format="PDF", save_all=True, append_images=pages[1:])

    images, skipped, truncated = extract_pdf_images(pdf.getvalue())

    assert len(images) == 8
    assert skipped == 0 and truncated is True
    assert images[0]["filename"] == "pdf-page-1-image-1.jpg"
    assert images[0]["page"] == 1
    image_data = b64decode(images[0]["data_url"].split(",", 1)[1])
    assert image_data.startswith(b"\xff\xd8\xff")
    with Image.open(BytesIO(image_data)) as image:
        assert image.size == (16, 12)
