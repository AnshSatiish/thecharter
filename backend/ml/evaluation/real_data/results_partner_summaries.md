# Summarizers on the partner's December 2026 documents

19 documents from the partner: 14 English and 3 French theses (body summarized, the author's English abstract as reference) and 2 photo series (captions summarized, the photographer's description as reference). ROUGE F1, mean ± standard deviation; fixed settings, nothing tuned. No generated data. Produced by `evaluate_partner_summaries.py`.

## thesis (English) (n = 14)

| Method | ROUGE-1 | ROUGE-2 | ROUGE-L |
|---|---|---|---|
| Lead-6 (first six sentences) | 0.299 ± 0.177 | 0.114 ± 0.153 | 0.183 ± 0.136 |
| TextRank (application fallback, six sentences) | 0.340 ± 0.096 | 0.064 ± 0.028 | 0.143 ± 0.034 |
| TF-IDF + cosine (earlier fallback, six sentences) | 0.290 ± 0.112 | 0.051 ± 0.028 | 0.119 ± 0.037 |
| gpt-oss-20b (live site, Groq) | 0.394 ± 0.045 | 0.070 ± 0.033 | 0.177 ± 0.028 |
| Llama 3.2 3B (back end, Ollama) | 0.403 ± 0.052 | 0.080 ± 0.032 | 0.182 ± 0.024 |

## thesis (French) (n = 3)

| Method | ROUGE-1 | ROUGE-2 | ROUGE-L |
|---|---|---|---|
| Lead-6 (first six sentences) | 0.025 ± 0.013 | 0.004 ± 0.006 | 0.017 ± 0.013 |
| TextRank (application fallback, six sentences) | 0.034 ± 0.002 | 0.000 ± 0.000 | 0.022 ± 0.002 |
| TF-IDF + cosine (earlier fallback, six sentences) | 0.054 ± 0.027 | 0.004 ± 0.006 | 0.027 ± 0.014 |
| gpt-oss-20b (live site, Groq) | 0.144 ± 0.168 | 0.016 ± 0.026 | 0.068 ± 0.072 |
| Llama 3.2 3B (back end, Ollama) | 0.403 ± 0.028 | 0.079 ± 0.033 | 0.183 ± 0.026 |

## photo series (n = 2)

| Method | ROUGE-1 | ROUGE-2 | ROUGE-L |
|---|---|---|---|
| Lead-6 (first six sentences) | 0.238 ± 0.117 | 0.066 ± 0.070 | 0.164 ± 0.071 |
| TextRank (application fallback, six sentences) | 0.224 ± 0.143 | 0.065 ± 0.056 | 0.142 ± 0.084 |
| TF-IDF + cosine (earlier fallback, six sentences) | 0.295 ± 0.020 | 0.074 ± 0.045 | 0.152 ± 0.038 |
| gpt-oss-20b (live site, Groq) | 0.272 ± 0.002 | 0.044 ± 0.016 | 0.146 ± 0.020 |
| Llama 3.2 3B (back end, Ollama) | 0.353 ± 0.069 | 0.061 ± 0.038 | 0.181 ± 0.032 |

## Cost

| Method | Words in the summary | Seconds per document | Fell back to TextRank |
|---|---|---|---|
| Lead-6 (first six sentences) | 146.3 | 0.03 | 0 of 19 |
| TextRank (application fallback, six sentences) | 606.3 | 3.03 | 0 of 19 |
| TF-IDF + cosine (earlier fallback, six sentences) | 822.3 | 0.2 | 0 of 19 |
| gpt-oss-20b (live site, Groq) | 262.3 | 10.53 | 0 of 19 |
| Llama 3.2 3B (back end, Ollama) | 340.7 | 563.05 | 0 of 19 |
