"""TextRank extractive summary: no model download. The fallback for the AI model.

TextRank (Mihalcea and Tarau, 2004) treats the document as a graph. Every sentence is a node; two sentences are
joined by an edge weighted by how many content words they share, divided by log(length) of each, so long sentences
do not win just for being long. PageRank then runs on that graph: a sentence scores high when many sentences that
themselves score high resemble it, the way a web page ranks high when well-linked pages link to it. The highest-scoring
sentences are copied word for word, in their original order.

The site's in-browser fallback (frontend/js/features/admin/summarize-local.js) implements the same method.
"""
import math
import re

import numpy as np

from app.text.normalize import WORD, is_content_word, split_sentences

SUMMARY_METHOD = "textrank-extractive"
MIN_WORDS = 3  # sentences with fewer content words (headings, fragments) are never chosen
HEADING_WORDS = 12  # a line this short without closing punctuation is a heading (a PDF's title lines)
DAMPING = 0.85  # PageRank's damping factor, the value used by Mihalcea and Tarau
MAX_ITERATIONS = 100
TOLERANCE = 1e-6  # stop when no score moves by more than this
_LINE_END = re.compile(r"[.!?…:;,][\"”’)\]]*$")
_SENTENCE_DONE = re.compile(r"[.!?…][\"”’)\]]*$")


def _separate_headings(text: str) -> str:
    """Put a blank line after each heading line, so a title is not glued to the first sentence."""
    lines = []
    for line in text.split("\n"):
        lines.append(line)
        bare = line.strip()
        if bare and not _LINE_END.search(bare) and len(bare.split()) <= HEADING_WORDS:
            lines.append("")
    return "\n".join(lines)


def _graph(words: list[frozenset[str]], nodes: list[int], n: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The sentence graph's edges (i < j) and weights: shared words / (log |Si| + log |Sj|).

    Only sentences that share at least one word are joined, so the pairs come from each word's list of sentences
    instead of comparing every sentence with every other one.
    """
    postings: dict[str, list[int]] = {}
    for i in nodes:
        for w in words[i]:
            postings.setdefault(w, []).append(i)
    keys = []
    for ids in postings.values():
        if len(ids) > 1:
            ids = np.asarray(ids, dtype=np.int64)
            a, b = np.triu_indices(len(ids), k=1)
            keys.append(ids[a] * n + ids[b])
    if not keys:
        empty = np.empty(0, dtype=np.int64)
        return empty, empty, np.empty(0)
    pairs, shared = np.unique(np.concatenate(keys), return_counts=True)
    i, j = pairs // n, pairs % n
    log_length = np.zeros(n)
    log_length[nodes] = [math.log(len(words[k])) for k in nodes]
    return i, j, shared / (log_length[i] + log_length[j])


def _pagerank(i: np.ndarray, j: np.ndarray, weight: np.ndarray, nodes: list[int], n: int) -> np.ndarray:
    """Weighted PageRank on the undirected graph: score = (1 - d) + d * sum(w_ji / out_j * score_j)."""
    score = np.zeros(n)
    score[nodes] = 1.0
    out = np.bincount(i, weight, n) + np.bincount(j, weight, n)  # each sentence's total edge weight
    out[out == 0] = 1.0
    is_node = score > 0
    for _ in range(MAX_ITERATIONS):
        flow = np.bincount(j, weight * score[i] / out[i], n) + np.bincount(i, weight * score[j] / out[j], n)
        new = np.where(is_node, (1 - DAMPING) + DAMPING * flow, 0.0)
        done = np.abs(new - score).max() < TOLERANCE
        score = new
        if done:
            break
    return score


def _ranked(text: str) -> tuple[list[str], list[int]]:
    """The text's sentences, and their indexes from highest to lowest TextRank score.

    A sentence repeated word for word (e.g. in two photo captions) is ranked once, so copies cannot vote for
    each other. Fragments and unfinished lines take part in no edge and come last.
    """
    sentences = split_sentences(_separate_headings(text or ""))
    n = len(sentences)
    keys = [" ".join(s.lower().split()) for s in sentences]
    first = {}
    for k, key in enumerate(keys):
        first.setdefault(key, k)
    unique = [k for k in range(n) if first[keys[k]] == k]

    words = [frozenset(w for w in (m.lower() for m in WORD.findall(s)) if is_content_word(w)) for s in sentences]
    complete = [bool(_SENTENCE_DONE.search(s)) for s in sentences]
    if not any(complete):  # notes or bullet points without full stops: every line may be chosen
        complete = [True] * n
    nodes = [k for k in unique if complete[k] and len(words[k]) >= MIN_WORDS]
    if not nodes:
        return sentences, unique

    score = _pagerank(*_graph(words, nodes, n), nodes, n)
    # equal scores (to 9 decimals) keep source order, as in the browser version
    return sentences, sorted(unique, key=lambda k: (-round(float(score[k]), 9), k))


def summarize(text: str, max_sentences: int = 3) -> str:
    """Keep the sentences with the highest TextRank scores, in source order."""
    if max_sentences < 1:
        return ""
    sentences, order = _ranked(text)
    if len(sentences) <= max_sentences:
        return " ".join(sentences)
    return " ".join(sentences[i] for i in sorted(order[:max_sentences]))


def representative_text(text: str, max_words: int) -> str:
    """Cut a long document down to about `max_words` words: its most representative sentences, in source order.

    The AI summarizer reads a limited number of words. Taking the first pages of a thesis would give it the title
    page, the table of contents and the acknowledgements; this keeps the highest-ranked sentences from the whole
    document instead. Text already within the limit is returned unchanged.
    """
    if len((text or "").split()) <= max_words:
        return text or ""
    sentences, order = _ranked(text)
    chosen, words = [], 0
    for i in order:
        n = len(sentences[i].split())
        if words + n > max_words:
            if words:
                break
            continue  # a single sentence longer than the whole budget (a PDF table flattened into one line)
        chosen.append(i)
        words += n
    return " ".join(sentences[i] for i in sorted(chosen))
