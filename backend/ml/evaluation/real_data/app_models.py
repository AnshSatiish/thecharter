"""The two models that write the application's AI summary drafts, called exactly as the application calls them.

  Llama 3.2 3B   the back end's summarizer (app/ai/summarization/abstractive.py) on the local Ollama server, with the
                 application's settings (llama3.2:3b, temperature 0.1, up to 8 pieces of 350 words from the document's
                 most representative sentences, about 100 words a piece, then about 300 words).
  gpt-oss-20b    the live site's summarizer: the deployed Vercel function (frontend/api/summarize.js) that sends the
                 text to Groq, asking for about 220 words as the upload page does. The page sends at most 16,000
                 characters; for a long document this module sends its most representative sentences up to that size,
                 as the page does for a thesis body. The author's abstract is never sent, so it cannot be copied.

If a model does not answer, the error is recorded and the application's fallback (a six-sentence TextRank summary) is
scored in its place, as an administrator would see it. Outputs are cached by the calling script so a run can resume.
"""
import json
import time
import urllib.error
import urllib.request

from app.ai.summarization import OllamaSummarizer, SummarizerUnavailable, summarize
from app.ai.summarization.extractive import representative_text
from app.core.config import get_settings

LLAMA = "Llama 3.2 3B (back end, Ollama)"
GPT_OSS = "gpt-oss-20b (live site, Groq)"
LIVE_FUNCTION = "https://thecharter.vercel.app/api/summarize"
LIVE_CHARS = 16000
LIVE_WORDS = 220
LIVE_PAUSE_S = 20  # Groq's free tier limits tokens per minute; one request is about 4,000 tokens in


def llama_summarizer() -> OllamaSummarizer:
    s = get_settings()
    return OllamaSummarizer(s.summary_model, s.summary_ollama_url, s.summary_max_new_tokens, 900)


def live_input(text: str) -> str:
    text = " ".join(text.split())
    if len(text) > LIVE_CHARS:
        text = representative_text(text, LIVE_CHARS // 5)
    return text[:LIVE_CHARS].rsplit(" ", 1)[0] if len(text) > LIVE_CHARS else text


def gpt_oss(text: str, tries: int = 4) -> str:
    body = json.dumps({"text": live_input(text), "words": LIVE_WORDS}).encode()
    last = ""
    for attempt in range(tries):
        request = urllib.request.Request(LIVE_FUNCTION, data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                out = json.loads(response.read().decode())
            time.sleep(LIVE_PAUSE_S)
            return out["summary"]
        except urllib.error.HTTPError as exc:
            last = f"HTTP {exc.code}: {exc.read().decode(errors='replace')[:160]}"
        except (urllib.error.URLError, TimeoutError, KeyError, ValueError) as exc:
            last = str(exc)[:160]
        time.sleep(60 * (attempt + 1))
    raise SummarizerUnavailable(last)


def run(label: str, fn, docs: list[dict], cache: dict, save) -> None:
    """Fill cache[label|id] for every document; on failure record the error and score the TextRank fallback."""
    for d in docs:
        key = f"{label}|{d['id']}"
        if key in cache:
            continue
        t0 = time.perf_counter()
        try:
            out, error = fn(d["input"]), None
        except SummarizerUnavailable as exc:
            out, error = summarize(d["input"], max_sentences=6), str(exc)[:200]
        seconds = time.perf_counter() - t0 - (LIVE_PAUSE_S if label == GPT_OSS and not error else 0)
        cache[key] = {"output": out, "seconds": round(seconds, 1), "error": error}
        save(cache)
        print(f"{label[:30]:30} {d['id']}  {cache[key]['seconds']:7.1f}s  {'FALLBACK ' + error if error else ''}",
              flush=True)
