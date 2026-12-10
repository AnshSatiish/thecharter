"""Exploratory data analysis of the partner's sample projects (real data only; no generated data).

Run from backend/ml with the backend's environment (needs matplotlib):

    python eda/eda_sample_projects.py

Covers every project the partner has supplied: the 9 sample projects (backend/data/samples/projects.json, two of
them theses with their PDFs) and the 19 supplied in December 2026 (backend/data/partner, 17 theses and 2 photo series,
read as app/scripts/partner_data.py and the loader read them; run `python -m app.scripts.fetch_partner` from
backend/api first). Prints the numbers used in the report, writes eda_summary.json and saves three figures in
figures/. The project similarity figure covers the 9 sample projects only.
"""
import json
import os
import sys
import tempfile
from collections import Counter
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
FIGURES = Path(os.environ.get("CHARTER_FIGURES", HERE / "figures"))
BACKEND = HERE.parents[1]
SAMPLES = BACKEND / "data" / "samples" / "projects.json"
PDFS = BACKEND.parent / "frontend" / "assets" / "pdfs"

# A temporary database, set before anything from the API is imported, so the real one is never touched.
os.environ["DATABASE_URL"] = "sqlite:///" + (Path(tempfile.mkdtemp(prefix="charter-eda-")) / "eda.db").as_posix()
sys.path.insert(0, str(BACKEND / "api"))

# The Charter's colours (ink and red) and font
BLUE, ORANGE = "#1f1d1b", "#E64626"
INK, MUTED, GRID = "#1f1d1b", "#6f675f", "#e2dbd0"
plt.rcParams.update({
    "font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 9, "axes.edgecolor": GRID, "axes.labelcolor": MUTED,
    "xtick.color": MUTED, "ytick.color": MUTED, "text.color": INK, "axes.spines.top": False,
    "axes.spines.right": False, "axes.titlesize": 10, "axes.titleweight": "bold", "axes.titlelocation": "left",
    "figure.dpi": 200, "savefig.bbox": "tight", "savefig.facecolor": "white",
})
SDG_COLOURS = {1: "#E5243B", 2: "#DDA63A", 3: "#4C9F38", 4: "#C5192D", 5: "#FF3A21", 6: "#26BDE2", 7: "#FCC30B",
               8: "#A21942", 9: "#FD6925", 10: "#DD1367", 11: "#FD9D24", 12: "#BF8B2E", 13: "#3F7E44", 14: "#0A97D9",
               15: "#56C02B", 16: "#00689D", 17: "#19486A"}  # the UN's own colour for each goal
CATEGORY_LABELS = {
    "wildlife": "Wildlife and human interaction", "anthropology": "Anthropology", "urban": "Urban life",
    "border": "Cross-border interactions", "news": "News",
}


def words(text: str | None) -> int:
    return len((text or "").split())


def short(title: str, limit: int = 30) -> str:
    title = title.split(":")[0]
    return title if len(title) <= limit else title[: limit - 1].rstrip() + "…"


def partner_projects() -> list[dict]:
    """The December 2026 projects with the fields the loader gives them (app/scripts/load_partner.py)."""
    from app.scripts.partner_data import first_sentences, manifest, pdf_text, photo_series, thesis_parts

    data, out = manifest(), []
    for spec in data["theses"]:
        abstract, _, _ = thesis_parts(spec)
        text, pages = pdf_text(spec["file"])
        out.append({"id": spec["id"], "title": spec["title"], "kind": "thesis", "category": spec.get("category", "anthropology"),
                    "description": first_sentences(abstract), "date": spec["date"], "lat": spec["lat"], "lng": spec["lng"],
                    "location_name": spec["location_name"], "keywords": list(spec.get("keywords") or []), "sdgs": [],
                    "images": [], "captions": [], "original_language": spec.get("language", "en"),
                    "author": {"name": spec["author"], "role": "academic"}, "pdf_words": words(text), "pdf_pages": pages})
    for spec in data["photo_series"]:
        description, photos = photo_series(spec)
        record = {"id": spec["id"], "title": spec["title"], "kind": "photo", "category": spec["category"],
                  "description": description, "date": spec["date"], "lat": spec["lat"], "lng": spec["lng"],
                  "location_name": spec["location_name"], "keywords": list(spec.get("keywords") or []), "sdgs": [],
                  "images": [name for name, _ in photos], "captions": [c for _, c in photos],
                  "original_language": spec.get("language", "en"), "author": {"name": spec["author"], "role": "journalist"}}
        if spec.get("document"):
            text, pages = pdf_text(f"{spec['folder']}/{spec['document']}")
            record |= {"pdf_words": words(text), "pdf_pages": pages}
        out.append(record)
    return out


def sample_projects() -> list[dict]:
    projects = json.loads(SAMPLES.read_text(encoding="utf-8"))
    for p in projects:
        p["kind"] = "thesis" if (PDFS / f"p{p['id']}.pdf").exists() else "photo"
        if p["kind"] == "thesis":
            from app.text.pdf import extract_pdf_text
            text, pages = extract_pdf_text((PDFS / f"p{p['id']}.pdf").read_bytes())
            p["pdf_words"], p["pdf_pages"] = words(text), pages
    return projects


def figure_categories_and_sdgs(projects: list[dict]) -> None:
    categories = Counter(p["category"] for p in projects)
    sdgs = Counter(s for p in projects for s in p["sdgs"])
    tagged = sum(1 for p in projects if p["sdgs"])
    fig, (left, right) = plt.subplots(1, 2, figsize=(7.2, 2.9), gridspec_kw={"width_ratios": [1, 1.25]})

    names = list(CATEGORY_LABELS)
    left.barh([CATEGORY_LABELS[n] for n in names][::-1], [categories.get(n, 0) for n in names][::-1], color=ORANGE, height=0.55)
    left.set_title(f"Projects per study category ({len(projects)})")
    left.set_xlabel("Projects")
    left.set_xticks(range(0, max(categories.values()) + 2, 5 if max(categories.values()) > 10 else 1))
    for y, n in enumerate([categories.get(n, 0) for n in names][::-1]):
        left.text(n + 0.08, y, str(n), va="center", color=INK)

    codes = sorted(sdgs, key=lambda s: int(s[3:]))
    right.bar([c[3:] for c in codes], [sdgs[c] for c in codes], color=[SDG_COLOURS[int(c[3:])] for c in codes], width=0.6)
    right.set_title(f"UN SDG tags (the {tagged} projects that have them)")
    right.set_xlabel("SDG number")
    right.set_ylabel("Projects")
    right.set_yticks(range(0, max(sdgs.values()) + 1))
    for axis in (left, right):
        axis.grid(axis="x" if axis is left else "y", color=GRID, linewidth=0.6)
        axis.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(FIGURES / "categories_and_sdgs.png")
    plt.close(fig)


def figure_text_lengths(projects: list[dict]) -> None:
    """Left: words of description and photo narration per photo project. Right: words of PDF text per thesis."""
    photo = sorted((p for p in projects if p["kind"] == "photo"),
                   key=lambda p: words(p["description"]) + sum(map(words, p.get("captions") or [])))
    theses = sorted((p for p in projects if p["kind"] == "thesis"), key=lambda p: p["pdf_words"])
    fig, (left, right) = plt.subplots(1, 2, figsize=(7.6, 5.2), gridspec_kw={"width_ratios": [1, 1], "wspace": 0.75})

    description = [words(p["description"]) for p in photo]
    narration = [sum(map(words, p.get("captions") or [])) for p in photo]
    labels = [f"{short(p['title'], 24)} ({len(p['images'])})" for p in photo]
    left.barh(labels, description, color=BLUE, height=0.6, label="Description", edgecolor="white", linewidth=1.2)
    left.barh(labels, narration, left=description, color=ORANGE, height=0.6, label="Photo narration",
              edgecolor="white", linewidth=1.2)
    top = max(d + n for d, n in zip(description, narration))
    for y, (d, n) in enumerate(zip(description, narration)):
        left.text(d + n + top * 0.015, y, f"{d + n:,}", va="center", color=INK, fontsize=7.5)
    left.set_xlim(0, top * 1.18)
    left.set_title(f"Photo projects ({len(photo)}): words of text")
    left.set_xlabel("Words (number of photographs in brackets)")
    left.legend(frameon=False, loc="lower right", fontsize=7.5)

    pdf = [p["pdf_words"] for p in theses]
    right.barh([short(p["title"], 24) for p in theses], [w / 1000 for w in pdf], color=BLUE, height=0.6)
    for y, w in enumerate(pdf):
        right.text(w / 1000 + max(pdf) / 1000 * 0.015, y, f"{w / 1000:.0f}k", va="center", color=INK, fontsize=7.5)
    right.set_xlim(0, max(pdf) / 1000 * 1.15)
    right.set_title(f"Theses ({len(theses)}): words of PDF text")
    right.set_xlabel("Thousands of words")
    for axis in (left, right):
        axis.tick_params(axis="y", labelsize=7.5)
        axis.grid(axis="x", color=GRID, linewidth=0.6)
        axis.set_axisbelow(True)
    fig.savefig(FIGURES / "text_lengths.png")
    plt.close(fig)


def passages_and_similarity(projects: list[dict]) -> tuple[dict[int, int], np.ndarray]:
    """Index the sample with the real sentence model and compare the projects with each other."""
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from app.db.models import SearchChunk
    from app.db.session import engine
    from app.scripts.seed import seed

    seed(engine)
    with Session(engine) as db:
        rows = db.execute(select(SearchChunk.project_id, SearchChunk.embedding)).all()
    counts = Counter(r.project_id for r in rows)
    ids = [p["id"] for p in projects]
    # One vector per project: the mean of its passage vectors, rescaled to unit length.
    means = []
    for pid in ids:
        mean = np.mean([r.embedding for r in rows if r.project_id == pid], axis=0)
        means.append(mean / np.linalg.norm(mean))
    means = np.asarray(means)
    return dict(counts), means @ means.T


def figure_similarity(projects: list[dict], similarity: np.ndarray) -> None:
    labels = [short(p["title"], 24) for p in projects]
    fig, axis = plt.subplots(figsize=(6.0, 4.6))
    image = axis.imshow(similarity, cmap="Blues", vmin=0, vmax=1)
    axis.set_xticks(range(len(labels)), labels, rotation=40, ha="right")
    axis.set_yticks(range(len(labels)), labels)
    for i in range(len(labels)):
        for j in range(len(labels)):
            axis.text(j, i, f"{similarity[i, j]:.2f}", ha="center", va="center", fontsize=7.5,
                      color="white" if similarity[i, j] > 0.6 else INK)
    axis.set_title("How close the projects are in meaning (cosine similarity)")
    for spine in axis.spines.values():
        spine.set_visible(False)
    axis.tick_params(length=0)
    fig.colorbar(image, ax=axis, fraction=0.045, pad=0.03).outline.set_visible(False)
    fig.tight_layout()
    fig.savefig(FIGURES / "project_similarity.png")
    plt.close(fig)


def describe(projects: list[dict]) -> dict:
    description = [words(p["description"]) for p in projects]
    captions = [words(c) for p in projects for c in p.get("captions") or []]
    with_photos = [p for p in projects if p["images"]]
    theses = [p for p in projects if p["kind"] == "thesis"]
    pdf = [p["pdf_words"] for p in projects if "pdf_words" in p]
    fields = ["title", "description", "category", "location_name", "lat", "lng", "date", "keywords", "sdgs", "images",
              "captions", "summary", "author"]
    return {
        "projects": len(projects),
        "kinds": dict(Counter(p["kind"] for p in projects)),
        "authors": len({p["author"]["name"] for p in projects}),
        "author_roles": dict(Counter(p["author"].get("role", "journalist") for p in projects)),
        "categories": dict(Counter(p["category"] for p in projects)),
        "categories_without_projects": [c for c in CATEGORY_LABELS if c not in {p["category"] for p in projects}],
        "projects_with_sdgs": sum(1 for p in projects if p["sdgs"]),
        "sdg_tags": dict(sorted(Counter(s for p in projects for s in p["sdgs"]).items(), key=lambda kv: int(kv[0][3:]))),
        "years": dict(sorted(Counter(p["date"][:4] for p in projects).items())),
        "original_language": dict(Counter(p.get("original_language", "en") for p in projects)),
        "description_words": {"min": min(description), "median": int(np.median(description)), "max": max(description)},
        "projects_with_photos": len(with_photos),
        "photos_per_project": dict(Counter(len(p["images"]) for p in with_photos)),
        "caption_words": {"captions": len(captions), "min": min(captions), "median": int(np.median(captions)),
                          "max": max(captions)} if captions else None,
        "projects_with_keywords": sum(1 for p in projects if p["keywords"]),
        "distinct_keywords": len({k.lower() for p in projects for k in p["keywords"]}),
        "keywords_shared_by_projects": {k: n for k, n in Counter(k.lower() for p in projects for k in set(p["keywords"])).items()
                                        if n > 1},
        "missing_or_empty_fields": {f: sum(1 for p in projects if not p.get(f) and p.get(f) != 0) for f in fields
                                    if any(not p.get(f) and p.get(f) != 0 for p in projects)},
        "theses": len(theses),
        "projects_with_pdf": len(pdf),
        "pdf_words": {"min": min(pdf), "median": int(np.median(pdf)), "max": max(pdf), "total": sum(pdf)} if pdf else None,
        "pdf_pages": {"min": min(p["pdf_pages"] for p in projects if "pdf_pages" in p),
                      "max": max(p["pdf_pages"] for p in projects if "pdf_pages" in p)} if pdf else None,
        "latitude_range": [min(p["lat"] for p in projects), max(p["lat"] for p in projects)],
        "southern_hemisphere_projects": sum(1 for p in projects if p["lat"] < 0),
        "locations": sorted(p["location_name"] for p in projects),
    }


def main() -> None:
    FIGURES.mkdir(exist_ok=True)
    sample = sample_projects()
    december = partner_projects()
    projects = sample + december
    passage_counts, similarity = passages_and_similarity(sample)
    off_diagonal = similarity[~np.eye(len(sample), dtype=bool)]
    pairs = [(float(similarity[i, j]), sample[i]["id"], sample[j]["id"])
             for i in range(len(sample)) for j in range(i + 1, len(sample))]
    summary = {
        "all": describe(projects),
        "sample": describe(sample),
        "december": describe(december),
        "sample_passages": {"total": sum(passage_counts.values()), "per_project_min": min(passage_counts.values()),
                            "per_project_max": max(passage_counts.values())},
        "sample_similarity": {"min": round(float(off_diagonal.min()), 2), "mean": round(float(off_diagonal.mean()), 2),
                              "max": round(float(off_diagonal.max()), 2),
                              "closest_pair": max(pairs)[1:], "furthest_pair": min(pairs)[1:]},
    }
    (HERE / "eda_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2, ensure_ascii=True))

    figure_categories_and_sdgs(projects)
    figure_text_lengths(projects)
    figure_similarity(sample, similarity)
    print("Figures written to", FIGURES)


if __name__ == "__main__":
    main()
