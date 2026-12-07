# The Charter

**Mapping the new world.** The Charter is a map-based research and photojournalism discovery platform developed as a COMP 385 AI Capstone Project at Centennial College for an external partner. It brings projects, locations, authors, photographs, and documents together for students and researchers.

> **Status:** In development. This README distinguishes implemented components from work that is not yet available. See the component READMEs for implementation details.

## What is implemented

- **Interactive globe frontend:** A static HTML, CSS, and JavaScript application using D3. It includes project pins, previews, filtering, project pages, and a photo viewer. It requires no React build or Google Maps API key.
- **FastAPI backend:** Project and author endpoints, filtering and nearby lookup, admin project management and verification routes, photo/PDF uploads, PDF text extraction, and keyword suggestions.
- **Project search:** Keyword, semantic, and hybrid search through `GET /api/projects/search`. Hybrid search combines keyword and semantic rankings using reciprocal rank fusion. Semantic results can identify the matching passage.
- **Text summarization:** Local Ollama integration using `llama3.2:3b`, with an extractive fallback (TF-IDF + cosine similarity) when the model is unavailable; on the live site, which has no backend, the same fallback runs in the browser.
- **Database:** SQLite for local development or PostgreSQL 16 with PostGIS and pgvector using Docker. Supabase SQL migrations are maintained separately for hosted data.
- **Evaluation and tests:** Model comparison, search evaluation, unit and integration tests, and search API load testing.

Some frontend screens and workflows are demonstration-oriented. In particular, the current passport-style email gate is **not production authentication**.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | HTML, CSS, JavaScript, D3 |
| API | Python, FastAPI |
| Local database | SQLite |
| Containerized database | PostgreSQL 16, PostGIS, pgvector |
| Hosted data configuration | Supabase SQL migrations |
| Semantic retrieval | `BAAI/bge-small-en-v1.5` |
| AI summarization | Ollama (`llama3.2:3b`) and TF-IDF + cosine similarity fallback (also in the browser) |
| Testing | pytest, API load tests |
| Development infrastructure | Docker Compose |

## Repository layout

```text
.
├── backend/
│   ├── api/             FastAPI application and tests
│   ├── data/            Partner samples, geography
│   ├── db/              PostgreSQL/PostGIS/pgvector Docker image
│   ├── ml/              EDA, model comparison, experiments, evaluation
│   └── load_testing/    Search API load tests and results
├── frontend/            Static D3 globe website
├── supabase/            Hosted database SQL migrations
├── docs/                Requirements, architecture, reports, security
├── docker-compose.yml  Database services
└── README.md
```

See [backend/README.md](backend/README.md), [backend/api/README.md](backend/api/README.md), [backend/ml/README.md](backend/ml/README.md), and [frontend/README.md](frontend/README.md) for detailed structure.

## Getting started

### Prerequisites

- Python 3.11 or later
- Docker and Docker Compose **only if using PostgreSQL**
- Ollama **optional**, for local abstractive summarization

### Clone and set up the API

```bash
git clone https://github.com/AnshSatiish/thecharter.git
cd thecharter
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1   Git Bash: source .venv/Scripts/activate
pip install -r requirements.txt
cp .env.example .env             # then edit; delete the DATABASE_URL line to use SQLite
python -m app.scripts.seed       # create tables and load the sample dataset (safe to rerun)

# Frontend: nothing to install, it is a static site
```

### Google Maps API key

Create a key in the Google Cloud Console. The key itself is free, and the Dynamic Maps SKU includes 10,000 free map loads per month, which comfortably covers development and demos. A billing-enabled Google Cloud project is still required.

Restrict the key to your development and deployment domains before committing anything, and never commit the key itself.

## Environment variables

Copy `backend/inference/.env.example` to `backend/inference/.env`, then fill in the values. The frontend has no environment file yet.

**backend/inference/.env**

Used today:

```
DATABASE_URL=postgresql+psycopg://charter:charter@localhost:5432/charter   # unset: sqlite:///./charter.db
ENV=development                  # development | production
ADMIN_TOKEN=dev-admin-token      # sent as the X-Admin-Token header; required when ENV=production
CORS_ORIGINS=http://localhost:5173,http://localhost:3031,http://localhost:8080
UPLOAD_DIR=../data/uploads       # unset: backend/data/uploads; served by the API at /files
MAX_IMAGE_MB=25                  # per photograph (JPEG, PNG or WebP)
MAX_PDF_MB=50                    # per project PDF
SEMANTIC_SEARCH=true             # false: keyword search only, the model is never loaded
EMBEDDING_MODEL=BAAI/bge-small-en-v1.5
EMBEDDING_CACHE_DIR=~/.cache/charter-models   # where the model is downloaded once (about 66 MB)
EMBEDDING_CHUNK_WORDS=40         # passage length, chosen by cross-validation
SEMANTIC_MIN_SCORE=0.575         # passages below this cosine similarity are treated as unrelated (cross-validated)
SEMANTIC_RELATIVE_CUT=0.95       # and passages below 95% of the best result's similarity
AI_SUMMARY=true                  # false: summary requests use the TF-IDF extractive method
SUMMARY_MODEL=llama3.2:3b        # local Ollama model; download once with `ollama pull`
SUMMARY_OLLAMA_URL=http://localhost:11434
SUMMARY_TIMEOUT_SECONDS=300
SUMMARY_MAX_NEW_TOKENS=500
```

Planned, not read by the code yet:

```
JWT_SECRET=<generate a long random string>
JWT_EXPIRY_MINUTES=60
ALLOWED_EMAIL_DOMAINS=example.edu,partner.org
GDELT_POLL_INTERVAL_HOURS=6
```

## Running the application

```bash
python -m app.scripts.seed
uvicorn app.main:app --reload --port 8000
```

API documentation: http://localhost:8000/docs  
Health endpoint: http://localhost:8000/health

### Run the frontend

In another terminal:

```bash
cd frontend
python -m http.server 8080
```

Open http://localhost:8080. On localhost, the frontend uses the FastAPI backend; after PDF analysis, up to eight embedded images can be reviewed and manually added as project photos. This extraction requires the backend; in Supabase-only mode, upload photos manually. Without the backend, the page shows projects uploaded to Supabase together with the built-in sample data, and without either, the sample data alone. No npm install or map API key is required.

### Optional local summarization

Install and start Ollama separately, then download the model:

```bash
ollama pull llama3.2:3b
```

When Ollama is unavailable, the API uses its extractive fallback (TF-IDF + cosine similarity).

## Search and machine learning

The API provides three search modes:

| Mode | Description |
| --- | --- |
| `keyword` | Lexical/full-text ranking |
| `semantic` | Embedding-based passage similarity |
| `hybrid` | Combines both ranked lists using reciprocal rank fusion |

Example:

```text
GET /api/projects/search?q=climate%20migration&mode=hybrid&limit=20
```

The application uses `BAAI/bge-small-en-v1.5` with 40-word passages. The evaluation in `backend/ml/evaluation/real_data` uses only the partner's 9 projects, with queries and reference summaries taken from the authors' own text: hybrid search put the right project first for 44 of 45 held-out queries.

**Evaluation limitation:** 9 projects and 45 queries are too few to separate the methods or to tune settings. Earlier experiments on generated projects and queries were withdrawn and their data deleted. Results should not be presented as validated performance on a large real-world collection.

## Testing

From `backend/api/` with dependencies installed:

```bash
pytest tests/unit
pytest
pytest --cov=app --cov-report=term-missing
ruff check .
```

The API tests cover unit and integration behavior; PostgreSQL-specific tests require a disposable PostgreSQL test database. See [backend/api/README.md](backend/api/README.md) and [backend/load_testing/](backend/load_testing/) for details.

## Current limitations and future work

The following should **not** be described as completed production features:

- Production user authentication and JWT-based sessions
- Automated category/SDG tagging pipeline
- CLIP-based image similarity search
- Automated news hotspot ingestion and approval
- Automated provenance or AI-image credibility scoring
- Retrieval-augmented research chatbot
- Database migrations through Alembic

Administrative verification is a human-controlled workflow, **not** an automated credibility guarantee. The current admin API uses a shared token; use appropriate secrets and security controls before any public deployment.

## Data, ethics, and rights

The Charter is designed to help users discover and examine research material, not to replace source evaluation or human editorial judgment. Project locations, author information, and photographs require careful handling. Demo imagery and partner materials may have rights or privacy restrictions; do not assume that inclusion in this repository grants reuse permission.

## Documentation

- [Backend overview](backend/README.md)
- [FastAPI application](backend/api/README.md)
- [Machine learning experiments](backend/ml/README.md)
- [Frontend](frontend/README.md)
- [Project documentation](docs/)

## Project context

**COMP 385 — AI Capstone Project, Centennial College.** Developed by the project team for an external partner. The repository remains under active development.
