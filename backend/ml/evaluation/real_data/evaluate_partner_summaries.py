"""Summarizers on the partner's December 2026 documents: `python evaluation/real_data/evaluate_partner_summaries.py`
(from backend/ml, after `python -m app.scripts.fetch_partner` in backend/api).

No generated data. Every reference is text its author wrote:
  17 theses       input: the thesis body, from the first words of the introduction to the end (the abstract, its
                  translation, acknowledgements and contents are left out, so no method can copy the reference);
                  reference: the author's own English abstract. 14 theses are in English, 3 in French (their
                  English abstract is still the reference, so these 3 are reported apart).
  2 photo series  input: Fabrice Mbonankira's captions; reference: his story description.
How each part is cut out of the files is in backend/api/app/scripts/partner_data.py and data/partner/manifest.json.

Methods, fixed settings, nothing tuned on these documents:
  Lead-6                         the first six sentences
  TF-IDF + cosine                the application's fallback (app/ai/summarization/extractive.py), six sentences
  Llama 3.2 3B, application      OllamaSummarizer.summarize as the application runs it: the document's most
                                 representative sentences (8 pieces of 350 words), a summary of each piece, then a
                                 summary of those
  Llama 3.2 3B, first pages      the same model and prompts on the first 2,800 words only (how the application read
                                 long documents before this change), to measure the difference
Llama runs on the local Ollama server, temperature 0.1. A call that fails is recorded and the application's TF-IDF
fallback is scored in its place, as the application would show it.

ROUGE F1 against the reference (rouge_score, stemming on). Model outputs are cached in partner_outputs.json so an
interrupted run resumes. Writes results_partner_summaries.json and .md next to this script.
"""
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ML = HERE.parents[1]
sys.path.insert(0, str(ML))
import common  # noqa: E402,F401  (points the API at a temporary database before app is imported)

import numpy as np  # noqa: E402
from rouge_score import rouge_scorer  # noqa: E402

from app.ai.summarization import OllamaSummarizer, SummarizerUnavailable, summarize  # noqa: E402
from app.ai.summarization.abstractive import _summarize_in_chunks  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.scripts.partner_data import manifest, photo_series, thesis_parts  # noqa: E402
from app.text.normalize import split_sentences  # noqa: E402

CACHE = HERE / "partner_outputs.json"
SCORER = rouge_scorer.RougeScorer(["rouge1", "rouge2", "rougeL"], use_stemmer=True)
FIRST_PAGES_WORDS = 350 * 8
GROUPS = ("thesis (English)", "thesis (French)", "photo series")

LEAD = "Lead-6 (first six sentences)"
TFIDF = "TF-IDF + cosine (application fallback, six sentences)"
LLAMA = "Llama 3.2 3B (application: representative sentences)"
LLAMA_FIRST = "Llama 3.2 3B (first 2,800 words only, previous behaviour)"


def documents() -> list[dict]:
    data = manifest()
    docs = []
    for spec in data["theses"]:
        abstract, body, _ = thesis_parts(spec)
        group = "thesis (French)" if spec["language"] == "fr" else "thesis (English)"
        docs.append({"id": spec["id"], "title": spec["title"], "group": group, "input": body, "reference": abstract})
    for spec in data["photo_series"]:
        description, photos = photo_series(spec)
        docs.append({"id": spec["id"], "title": spec["title"], "group": "photo series",
                     "input": "\n\n".join(caption for _, caption in photos), "reference": description})
    return docs


def llama() -> OllamaSummarizer:
    s = get_settings()
    return OllamaSummarizer(s.summary_model, s.summary_ollama_url, s.summary_max_new_tokens, 900)


def llama_first_pages(model: OllamaSummarizer, text: str) -> str:
    first = " ".join(text.split()[:FIRST_PAGES_WORDS])
    return _summarize_in_chunks(first, lambda p: model._generate(p, target_words=100), 350, 8,
                                lambda c: model._generate(c, target_words=300))


def rouge(candidate: str, reference: str) -> dict[str, float]:
    s = SCORER.score(reference, candidate)
    return {k: s[k].fmeasure for k in ("rouge1", "rouge2", "rougeL")}


def run_model(label: str, fn, docs: list[dict], cache: dict) -> None:
    for d in docs:
        key = f"{label}|{d['id']}"
        if key in cache:
            continue
        t0 = time.perf_counter()
        try:
            out, error = fn(d["input"]), None
        except SummarizerUnavailable as exc:
            out, error = summarize(d["input"], max_sentences=6), str(exc)[:200]
        cache[key] = {"output": out, "seconds": round(time.perf_counter() - t0, 1), "error": error}
        CACHE.write_text(json.dumps(cache, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{label[:28]:28} {d['id']}  {cache[key]['seconds']:7.1f}s  {'FALLBACK ' + error if error else ''}",
              flush=True)


def main() -> None:
    docs = documents()
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    for label, fn in {LEAD: lambda t: " ".join(split_sentences(t)[:6]),
                      TFIDF: lambda t: summarize(t, max_sentences=6)}.items():
        for d in docs:
            t0 = time.perf_counter()
            cache[f"{label}|{d['id']}"] = {"output": fn(d["input"]), "seconds": round(time.perf_counter() - t0, 2),
                                           "error": None}
    model = llama()
    run_model(LLAMA, model.summarize, docs, cache)
    if "--skip-first-pages" not in sys.argv:
        run_model(LLAMA_FIRST, lambda t: llama_first_pages(model, t), docs, cache)

    labels = [m for m in (LEAD, TFIDF, LLAMA, LLAMA_FIRST) if all(f"{m}|{d['id']}" in cache for d in docs)]
    report = {
        "documents": [{"id": d["id"], "title": d["title"], "group": d["group"],
                       "input_words": len(d["input"].split()), "reference_words": len(d["reference"].split())}
                      for d in docs],
        "methods": {},
    }
    for label in labels:
        runs = [cache[f"{label}|{d['id']}"] for d in docs]
        scores = [rouge(r["output"], d["reference"]) for r, d in zip(runs, docs)]
        m = {"seconds_per_doc": round(float(np.mean([r["seconds"] for r in runs])), 2),
             "output_words": round(float(np.mean([len(r["output"].split()) for r in runs])), 1),
             "fallbacks": sum(1 for r in runs if r["error"])}
        for group in GROUPS:
            idx = [i for i, d in enumerate(docs) if d["group"] == group]
            m[group] = {k: {"mean": float(np.mean([scores[i][k] for i in idx])),
                            "sd": float(np.std([scores[i][k] for i in idx], ddof=1)) if len(idx) > 1 else 0.0}
                        for k in ("rouge1", "rouge2", "rougeL")} | {"n": len(idx)}
        m["per_document"] = {str(d["id"]): {"rougeL": round(s["rougeL"], 4), "output": r["output"], "error": r["error"]}
                             for d, s, r in zip(docs, scores, runs)}
        report["methods"][label] = m
    (HERE / "results_partner_summaries.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    counts = {g: sum(1 for d in docs if d["group"] == g) for g in GROUPS}
    out = ["# Summarizers on the partner's December 2026 documents", "",
           f"{len(docs)} documents from the partner: {counts['thesis (English)']} English and {counts['thesis (French)']} "
           f"French theses (body summarized, the author's English abstract as reference) and {counts['photo series']} "
           "photo series (captions summarized, the photographer's description as reference). ROUGE F1, mean ± standard "
           "deviation; fixed settings, nothing tuned. No generated data. Produced by `evaluate_partner_summaries.py`.", ""]
    for group in GROUPS:
        out += [f"## {group} (n = {counts[group]})", "", "| Method | ROUGE-1 | ROUGE-2 | ROUGE-L |", "|---|---|---|---|"]
        for label in labels:
            g = report["methods"][label][group]
            cell = lambda k: f"{g[k]['mean']:.3f} ± {g[k]['sd']:.3f}"  # noqa: E731
            out.append(f"| {label} | {cell('rouge1')} | {cell('rouge2')} | {cell('rougeL')} |")
        out.append("")
    out += ["## Cost", "", "| Method | Words in the summary | Seconds per document | Fell back to TF-IDF |", "|---|---|---|---|"]
    for label in labels:
        m = report["methods"][label]
        out.append(f"| {label} | {m['output_words']} | {m['seconds_per_doc']} | {m['fallbacks']} of {len(docs)} |")
    (HERE / "results_partner_summaries.md").write_text("\n".join(out) + "\n", encoding="utf-8")
    print("\n".join(out).encode("ascii", "replace").decode())


if __name__ == "__main__":
    main()
