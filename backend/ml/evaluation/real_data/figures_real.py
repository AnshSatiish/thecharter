"""Figures for the real-data evaluation: `python evaluation/real_data/figures_real.py` (from backend/ml).

Reads the results next to this script and writes PNGs to figures/ (or to the folder in CHARTER_FIGURES):
  results.json                      search on the 9 sample projects     search_methods_real.png, confusion_real.png
  results_partner.json              search on all 28 partner projects   search_methods_partner.png, confusion_partner.png
  results_summaries.json            summarizers on the 9 samples        summarizers_real.png
  results_partner_summaries.json    summarizers on the 19 December documents   summarizers_partner.png
A missing results file is skipped.
"""
import json
import os
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
FIGURES = Path(os.environ.get("CHARTER_FIGURES", HERE / "figures"))
DATA = HERE.parents[2] / "data"
# The Charter's colours (ink and red) and font
BLUE, ORANGE, INK, MUTED, GRID = "#1f1d1b", "#E64626", "#1f1d1b", "#6f675f", "#e2dbd0"
plt.rcParams.update({"font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 8.5, "axes.edgecolor": GRID,
                     "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED, "axes.spines.top": False,
                     "axes.spines.right": False, "axes.titlesize": 10, "axes.titleweight": "bold",
                     "axes.titlelocation": "left", "figure.dpi": 200, "savefig.bbox": "tight", "savefig.facecolor": "white"})
SHORT = {"Keyword (full-text)": "Keyword\nfull-text", "TF-IDF": "TF-IDF", "all-MiniLM-L6-v2": "all-MiniLM\nL6-v2",
         "paraphrase-multilingual-MiniLM-L12-v2": "multilingual\nMiniLM-L12", "bge-small-en-v1.5": "bge-small\nen-v1.5"}
SUMMARIZERS = {
    "Lead-2 (first two sentences)": "Lead-2", "TextRank (application fallback)": "TextRank",
    "TF-IDF + cosine (earlier fallback)": "TF-IDF +\ncosine", "distilbart-cnn-6-6": "distilbart\ncnn-6-6",
    "t5-small (summarization)": "t5-small", "flan-t5-small": "flan-t5\nsmall", "flan-t5-base": "flan-t5\nbase",
    "gpt-oss-20b (live site, Groq)": "gpt-oss-20b\n(live site)", "Llama 3.2 3B (back end, Ollama)": "Llama 3.2 3B\n(back end)",
    "Lead-6 (first six sentences)": "Lead-6", "TextRank (application fallback, six sentences)": "TextRank",
    "TF-IDF + cosine (earlier fallback, six sentences)": "TF-IDF +\ncosine",
    "Llama 3.2 3B (first 2,800 words only, previous behaviour)": "Llama 3.2 3B\nfirst pages",
}


def titles() -> dict[int, str]:
    out = {p["id"]: p["title"] for p in json.loads((DATA / "samples" / "projects.json").read_text(encoding="utf-8"))}
    manifest = DATA / "partner" / "manifest.json"
    if manifest.exists():
        data = json.loads(manifest.read_text(encoding="utf-8"))
        out |= {p["id"]: p["title"] for p in data["theses"] + data["photo_series"]}
    return out


def search_figures(report: dict, suffix: str) -> None:
    labels = list(report["ranking"])
    fig, axis = plt.subplots(figsize=(7.2, 3.0))
    x = np.arange(len(labels))
    low = min(min(report["ranking"][l]["all"][k] for l in labels) for k in ("hit1", "mrr"))
    for j, (key, colour, name) in enumerate((("hit1", BLUE, "Hit@1"), ("mrr", ORANGE, "MRR"))):
        values = [report["ranking"][l]["all"][key] for l in labels]
        axis.bar(x + (j - 0.5) * 0.36, values, 0.34, color=colour, label=name)
        for xi, v in zip(x + (j - 0.5) * 0.36, values):
            axis.text(xi, v + 0.01, f"{v:.2f}", ha="center", fontsize=7)
    axis.set_xticks(x, [SHORT.get(l, l) for l in labels])
    axis.set_ylim(max(0.0, np.floor(low * 10) / 10 - 0.1), 1.06)
    axis.set_ylabel(f"Share of {report['queries']} held-out queries")
    axis.set_title(f"Search methods on {report['projects']} partner projects (no cut-off)")
    axis.grid(axis="y", color=GRID, linewidth=0.6)
    axis.set_axisbelow(True)
    axis.legend(frameon=False, ncols=2, loc="upper left")
    fig.savefig(FIGURES / f"search_methods_{suffix}.png")
    plt.close(fig)

    names = titles()
    matrix = report["confusion"]["hybrid"]
    rows = list(matrix)
    cols = rows + ["none"]
    counts = np.array([[matrix[r][c] for c in cols] for r in rows])
    big = len(rows) > 12
    short = lambda pid: (names[int(pid)][:22] + "…") if len(names[int(pid)]) > 23 else names[int(pid)]  # noqa: E731
    fig, axis = plt.subplots(figsize=(7.4, 7.6) if big else (7.2, 5.0))
    signed = np.where(np.eye(len(rows), len(cols), dtype=bool), counts, -counts)
    cmap = matplotlib.colors.LinearSegmentedColormap.from_list(
        "charter", [(0, "#C8351B"), (0.4, "#ee9a82"), (0.5, "#fbf8f3"), (0.6, "#c9dcae"), (1, "#4f8a0a")])
    cmap.set_bad("white")  # empty cells stay white: green = right project first, red = another project first
    axis.imshow(np.ma.masked_where(counts == 0, signed), cmap=cmap, vmin=-5, vmax=5)
    for i in range(len(rows)):
        for j in range(len(cols)):
            if counts[i, j]:
                axis.text(j, i, str(counts[i, j]), ha="center", va="center", fontsize=7 if big else 9, fontweight="bold",
                          color="white" if abs(signed[i, j]) >= 3 else INK)
    axis.set_xticks(range(len(cols)), cols, fontsize=6.5 if big else 8.5, rotation=90 if big else 0)
    axis.set_yticks(range(len(rows)), [f"{short(r)} ({r})" for r in rows], fontsize=6.5 if big else 8.5)
    axis.set_xlabel("Project returned first (id)")
    axis.set_title(f"Hybrid search: project of each held-out query vs first result ({sum(counts.ravel())} queries)")
    for spine in axis.spines.values():
        spine.set_visible(False)
    axis.tick_params(length=0)
    fig.savefig(FIGURES / ("confusion_real.png" if suffix == "real" else f"confusion_{suffix}.png"))
    plt.close(fig)


def summary_figure(report: dict) -> None:
    ok = [l for l, m in report["methods"].items() if "error" not in m]
    fig, axis = plt.subplots(figsize=(7.4, 3.1))
    x = np.arange(len(ok))
    for j, (key, colour, name) in enumerate((("rouge1", BLUE, "ROUGE-1"), ("rougeL", ORANGE, "ROUGE-L"))):
        means = [report["methods"][l][key]["mean"] for l in ok]
        sds = [report["methods"][l][key]["sd"] for l in ok]
        axis.bar(x + (j - 0.5) * 0.36, means, 0.34, yerr=sds, capsize=3, color=colour, label=name,
                 error_kw={"elinewidth": 1, "ecolor": MUTED})
        for xi, v in zip(x + (j - 0.5) * 0.36, means):
            axis.text(xi + 0.02, v + 0.005, f"{v:.2f}", ha="left", fontsize=6.5)
    axis.set_xticks(x, [SUMMARIZERS.get(l, l) for l in ok], fontsize=7.5)
    axis.set_ylabel("ROUGE F1 (mean over documents)")
    axis.set_title(f"Summarizers on the partner's sample documents ({len(report['documents'])} documents)")
    axis.grid(axis="y", color=GRID, linewidth=0.6)
    axis.set_axisbelow(True)
    top = max(report["methods"][l][k]["mean"] + report["methods"][l][k]["sd"] for l in ok for k in ("rouge1", "rougeL"))
    axis.set_ylim(0, top * 1.22)
    axis.legend(frameon=False, ncols=2, loc="upper center")
    fig.savefig(FIGURES / "summarizers_real.png")
    plt.close(fig)


def partner_summary_figure(report: dict) -> None:
    methods = list(report["methods"])
    groups = [g for g in ("thesis (English)", "thesis (French)", "photo series")
              if report["methods"][methods[0]].get(g, {}).get("n")]
    colours = {"thesis (English)": BLUE, "thesis (French)": MUTED, "photo series": ORANGE}
    fig, axis = plt.subplots(figsize=(7.4, 3.1))
    x = np.arange(len(methods))
    width = 0.8 / len(groups)
    for j, group in enumerate(groups):
        means = [report["methods"][m][group]["rougeL"]["mean"] for m in methods]
        sds = [report["methods"][m][group]["rougeL"]["sd"] for m in methods]
        n = report["methods"][methods[0]][group]["n"]
        offset = (j - (len(groups) - 1) / 2) * width
        axis.bar(x + offset, means, width * 0.92, yerr=sds if n > 2 else None, capsize=2, color=colours[group],
                 label=f"{group[0].upper() + group[1:]} ({n})", error_kw={"elinewidth": 0.8, "ecolor": MUTED})
        for xi, v in zip(x + offset, means):
            axis.text(xi, v + 0.004, f"{v:.2f}", ha="center", fontsize=6)
    axis.set_xticks(x, [SUMMARIZERS.get(m, m) for m in methods], fontsize=7.5)
    axis.set_ylabel("ROUGE-L F1 (mean over documents)")
    axis.set_title(f"Summarizers on the partner's December documents ({len(report['documents'])} documents)")
    axis.grid(axis="y", color=GRID, linewidth=0.6)
    axis.set_axisbelow(True)
    axis.legend(frameon=False, ncols=3, loc="upper left", fontsize=7.5)
    axis.set_ylim(0, axis.get_ylim()[1] * 1.12)
    fig.savefig(FIGURES / "summarizers_partner.png")
    plt.close(fig)


def load(name: str) -> dict | None:
    path = HERE / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


if __name__ == "__main__":
    FIGURES.mkdir(exist_ok=True)
    for name, suffix in (("results.json", "real"), ("results_partner.json", "partner")):
        if (report := load(name)) is not None:
            search_figures(report, suffix)
    if (report := load("results_summaries.json")) is not None:
        summary_figure(report)
    if (report := load("results_partner_summaries.json")) is not None:
        partner_summary_figure(report)
    print("figures in", FIGURES, file=sys.stderr)
