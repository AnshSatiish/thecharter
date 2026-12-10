"""Download the partner's December 2026 files: `python -m app.scripts.fetch_partner` (run from backend/api/).

The files are not in git (about 300 MB). data/partner/files.tsv lists each one: folder, file name, Google Drive id.
Files already on disk are skipped. Two of the theses start with a saved HTTP header before %PDF-; they are kept
byte for byte (the readers skip it).
"""
import sys
from pathlib import Path
from urllib.request import Request, urlopen

from app.scripts.partner_data import PARTNER

FILES = PARTNER / "files.tsv"
DOWNLOAD = "https://drive.usercontent.google.com/download?id={id}&export=download&confirm=t"


def rows() -> list[tuple[str, str, str]]:
    out = []
    for line in FILES.read_text(encoding="utf-8").splitlines():
        if line.strip():
            folder, name, file_id = line.split("\t")
            out.append((folder, name, file_id))
    return out


def fetch(folder: str, name: str, file_id: str) -> Path:
    target = PARTNER / folder / name
    if target.exists() and target.stat().st_size > 0:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(Request(DOWNLOAD.format(id=file_id), headers={"User-Agent": "thecharter"}), timeout=300) as response:
        data = response.read()
    if data[:15].lstrip().lower().startswith(b"<!doctype html"):
        raise RuntimeError(f"{folder}/{name}: Google Drive sent a web page instead of the file")
    partial = target.with_suffix(target.suffix + ".part")
    partial.write_bytes(data)
    partial.replace(target)
    return target


def main() -> None:
    listed = rows()
    for i, (folder, name, file_id) in enumerate(listed, 1):
        path = fetch(folder, name, file_id)
        print(f"[{i}/{len(listed)}] {path.relative_to(PARTNER)} ({path.stat().st_size / 1e6:.1f} MB)")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
