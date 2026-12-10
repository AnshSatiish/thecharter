"""TF-IDF + cosine similarity sentence selection: the application's fallback until December 2026, kept as a baseline.

Every sentence becomes a TF-IDF vector, the whole document becomes one more vector, and the sentences closest to the
document (highest cosine similarity) are kept, in their original order. The application now uses TextRank
(app/ai/summarization/extractive.py); this copy lets the evaluation compare the two on the same documents.
"""
import math
from collections import Counter

from app.ai.summarization.extractive import _SENTENCE_DONE, MIN_WORDS, _separate_headings
from app.text.normalize import WORD, is_content_word, split_sentences


def _vector(words: list[str], idf: dict[str, float]) -> dict[str, float]:
    weights = {w: (1 + math.log(c)) * idf[w] for w, c in Counter(words).items()}
    norm = math.sqrt(sum(v * v for v in weights.values())) or 1.0
    return {w: v / norm for w, v in weights.items()}


def summarize_tfidf(text: str, max_sentences: int = 3) -> str:
    sentences = split_sentences(_separate_headings(text or ""))
    if max_sentences < 1 or not sentences:
        return ""
    if len(sentences) <= max_sentences:
        return " ".join(sentences)
    tokens = [[w for w in (m.lower() for m in WORD.findall(s)) if is_content_word(w)] for s in sentences]
    document_frequency = Counter(word for words in tokens for word in set(words))
    if not document_frequency:
        return " ".join(sentences[:max_sentences])
    n = len(sentences)
    idf = {w: math.log((n + 1) / (c + 1)) + 1 for w, c in document_frequency.items()}
    document = _vector([w for words in tokens for w in words], idf)
    complete = [bool(_SENTENCE_DONE.search(s)) for s in sentences]
    if not any(complete):
        complete = [True] * n
    similarity = [sum(v * document.get(w, 0.0) for w, v in _vector(words, idf).items())
                  if ok and len(words) >= MIN_WORDS else 0.0 for words, ok in zip(tokens, complete)]
    best, seen = [], set()
    for i in sorted(range(n), key=lambda i: (-similarity[i], i)):
        key = " ".join(sentences[i].lower().split())
        if key in seen:
            continue
        seen.add(key)
        best.append(i)
        if len(best) == max_sentences:
            break
    return " ".join(sentences[i] for i in sorted(best))
