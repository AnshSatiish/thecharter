# Summarizers on the partner's real projects

9 documents: 7 photo projects (narration summarized, the author's description as reference) and 2 theses (the first 2100 words of the introduction summarized, the author's abstract as reference). ROUGE F1, mean ± standard deviation over the documents; fixed settings, nothing tuned. No generated data. Produced by `evaluate_summaries_real.py`.

| Method | ROUGE-1 | ROUGE-2 | ROUGE-L | ROUGE-L photo projects | ROUGE-L theses | Seconds per document |
|---|---|---|---|---|---|---|
| Lead-2 (first two sentences) | 0.248 ± 0.104 | 0.063 ± 0.060 | 0.175 ± 0.075 | 0.201 | 0.085 | 0.0 |
| TextRank (application fallback) | 0.214 ± 0.089 | 0.047 ± 0.049 | 0.156 ± 0.070 | 0.166 | 0.123 | 0.003 |
| TF-IDF + cosine (earlier fallback) | 0.235 ± 0.075 | 0.049 ± 0.046 | 0.160 ± 0.058 | 0.168 | 0.133 | 0.001 |
| distilbart-cnn-6-6 | 0.234 ± 0.070 | 0.065 ± 0.056 | 0.166 ± 0.059 | 0.188 | 0.090 | 13.84 |
| t5-small (summarization) | 0.243 ± 0.102 | 0.053 ± 0.054 | 0.142 ± 0.061 | 0.158 | 0.085 | 5.08 |
| flan-t5-small | 0.156 ± 0.094 | 0.025 ± 0.066 | 0.112 ± 0.066 | 0.133 | 0.041 | 2.11 |
| flan-t5-base | 0.230 ± 0.142 | 0.066 ± 0.084 | 0.168 ± 0.116 | 0.208 | 0.029 | 5.55 |
| gpt-oss-20b (live site, Groq) | 0.206 ± 0.111 | 0.054 ± 0.025 | 0.120 ± 0.035 | 0.107 | 0.163 | 1.0 |
| Llama 3.2 3B (back end, Ollama) | 0.222 ± 0.121 | 0.057 ± 0.035 | 0.129 ± 0.039 | 0.111 | 0.190 | 117.5 |
