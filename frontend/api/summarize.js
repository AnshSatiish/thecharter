// AI summary for the live site, which has no backend of its own: a Vercel serverless function that asks an open-weight
// model on Groq's API to summarize the text the browser read from the PDF. Groq made its Llama models Enterprise-only
// in late 2026, so the default is OpenAI's open-weight gpt-oss-20b (set GROQ_MODEL to use another). The key lives only
// here, as the GROQ_API_KEY environment variable in Vercel; the page never sees it. The prompt is the same as the
// backend's Ollama summarizer (backend/api/app/ai/summarization/abstractive.py). Without a key, or if Groq fails, the
// page falls back to the TextRank draft made in the browser. Administrators review and edit every draft before publishing.
const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
const REASONS = /^openai\/gpt-oss/.test(MODEL);   // a reasoning model: its thinking tokens count against the limit
const MAX_CHARS = 16000;   // about 4,000 tokens: one request stays inside the free tier's per-minute token limit
const ALLOWED = /^(https:\/\/thecharter(-[a-z0-9-]+)?\.vercel\.app|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const INTRO = /^(?:here(?:'s| is)\s+(?:a\s+)?summary(?:\s+of\s+(?:the\s+)?(?:report|document|text))?|summary)\s*:?\s*/i;

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  const origin = req.headers.origin || "";
  if (origin && !ALLOWED.test(origin)) return res.status(403).json({ error: "This site only." });
  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(503).json({ error: "AI summaries are not set up on this site yet (GROQ_API_KEY is missing)." });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  const text = String(body?.text || "").slice(0, MAX_CHARS).trim();
  const words = Math.min(300, Math.max(80, Number(body?.words) || 200));
  if (text.length < 200) return res.status(400).json({ error: "There is not enough text in this PDF to summarize." });

  // Reasoning models follow instructions best from the user message, so the output rule goes there.
  const prompt = `Summarize this report accurately in about ${words} words. Preserve its key people, places, issues, `
    + `and findings. Use only facts in the report; do not add assumptions. Output only the summary sentences: `
    + `no heading, introduction, or commentary.\n\nREPORT:\n${text}\n\nSUMMARY:`;
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", signal: ctrl.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL, temperature: REASONS ? 0.5 : 0.1, max_completion_tokens: REASONS ? 2000 : 500,
        ...(REASONS ? { reasoning_effort: "low", include_reasoning: false } : {}),
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ error: out?.error?.message || `Groq answered HTTP ${r.status}.` });
    const choice = out?.choices?.[0];
    let summary = String(choice?.message?.content || "").trim().replace(INTRO, "").replace(/\s+([.,;:!?])/g, "$1").trim();
    if (!summary) return res.status(502).json({ error: "The model returned an empty summary." });
    if (choice.finish_reason === "length") return res.status(502).json({ error: "The model stopped before finishing the summary." });
    return res.status(200).json({ summary, model: MODEL });
  } catch (e) {
    return res.status(504).json({ error: e.name === "AbortError" ? "The AI model took too long to answer." : "Could not reach the AI model." });
  } finally { clearTimeout(timer); }
};
