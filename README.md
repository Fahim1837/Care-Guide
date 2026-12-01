# Ledger Intake

Upload invoices and related records, monitor extraction, inspect source evidence, and resolve exceptions. Documents handles intake and source review. Invoices handles corrections, manual records, and generated PDFs.

## Local setup

Use Python 3.14, Node 24, pnpm, and Redis. The backend Python dependencies provide the OCR engine, and the checkout includes its English language data. In the repository root, create `.env.development` with your local settings.

```dotenv
DJANGO_SECRET_KEY=replace-with-a-local-random-secret
DJANGO_DEBUG=1
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
DJANGO_PUBLIC_API_URL=http://localhost:8000
PUBLIC_APP_URL=http://localhost:3000
DJANGO_EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend
CELERY_BROKER_URL=redis://localhost:6379/0
OPENAI_API_KEY=
```

Start Redis, then install dependencies and start Django.

```sh
cd backend
python -m venv .venv
# Activate .venv with the script for your shell.
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

In a second terminal, activate the same environment and start the worker from `backend/`. The solo pool runs one task at a time on Windows, Linux, and macOS. Set the same `CELERY_TASK_DEFAULT_QUEUE` in Django and Celery. If you run another checkout against the same Redis database, give each checkout its own queue. When moving to a new queue, let pending jobs finish with the old worker before restarting both processes.

```sh
python -m celery -A config worker --pool=solo --loglevel=INFO
```

In a third terminal, start the frontend.

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:3000`, register, and use the verification code printed in the Django terminal. For a local disposable demo, set `RECRUITER_PASSWORD` and use the Recruiter login. The demo account is disabled in production.

## Production deployment

Build and push the backend image from your workstation, transfer the frontend files over SSH, and start the release on the VPS with Docker Compose. [Production deployment guide](docs/backend/vps-deployment.md)

## Walkthrough

The [32-second walkthrough](docs/reviews/documents-walkthrough.webm) shows the workflow against the Compose stack.

1. Upload the PDF, its copy, the matching CSV and the conflicting XLSX from the [sample files](sample-data/documents/README.md). Watch the latest batch update as the worker finishes each file.
2. Review the PDF. Compare it with the XLSX to see the two totals and their source locations. Correct the invoice or acknowledge the comparison as reviewed.
3. Search for `DEMO-00001` and open a result. Return from the Invoice editor to the same selected result and register filters.
4. Upload the Cedar Logistics report. Review pages 1–24 beside the page 24 invoice index and exclude the report section. The 12 numbered invoices and original 200 pages remain available.
5. Upload the corrupt fixture to see fresh-copy guidance. For a transient queue failure, restore the broker and use Retry processing.

## Extraction and checks

Local extraction uses deterministic parsing and can run offline. The worker loads the Tesseract engine from `tesserocr` and reads the project's English language data directly. OCR is ready after installing `backend/requirements.txt` on a supported Python wheel target. Set `OPENAI_API_KEY` in both Django and the worker to enable LangChain extraction and Concept search over embedded source chunks. The worker sends parsed document text to OpenAI and Django sends Concept search queries. Set `OPENAI_MODEL` in the worker to choose the extraction model. Document activity records provider failures, and local extraction and term search continue to work. If uploads remain queued, verify that both processes use the same Redis URL, queue, database, and media directory.

From `backend/`, run `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test`. From `frontend/`, run `pnpm test`, `pnpm lint`, and `pnpm build`.

The [architecture](ARCHITECTURE.md) covers deployment, storage, and search. The [evaluation replay](docs/reviews/documents-evaluation.md) links to the packaged corpus, reports the current scores, and explains how to rerun the evaluator attached to the requirements guide.

The Documents redesign used the GPT-6.2 Astra review PDFs as requirements and design inputs, with Codex assistance for implementation, tests, and documentation. The runtime extraction prompt and JSON schema are defined in [extraction.py](backend/documents/extraction.py).
