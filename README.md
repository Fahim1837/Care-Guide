# Ledger Intake

Ledger Intake is an AI-powered document intelligence system for reviewing invoices and supporting financial records. Upload files in batches, monitor processing, and inspect extracted invoice fields and line items beside their source pages or spreadsheet rows. The workspace flags missing values, arithmetic errors, duplicates, and discrepancies between sources. Reviewers can compare PDF with PDF or spreadsheet evidence, correct records, and export the latest saved invoice as a PDF.

- **Documents** handles uploads, job status, original files, source evidence, failed-job retries, and Keyword and Concept search.
- **Invoices** handles the review queue, manual entries, corrections, source classification, and PDF preview and download.

## Run locally

Use Python 3.14, Node.js 24, pnpm 10.28.2, PostgreSQL, and Redis. Start PostgreSQL and Redis before starting the app. Create a local PostgreSQL database and login that owns it. For the Django test suite, give the local login permission to create a test database.

Create `.env.development` at the repository root. Use the credentials for your local PostgreSQL database.

```dotenv
DJANGO_SECRET_KEY=replace-with-a-local-random-secret
DJANGO_DEBUG=1
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
DJANGO_PUBLIC_API_URL=http://localhost:8000
PUBLIC_APP_URL=http://localhost:3000
CORS_ALLOWED_ORIGINS=http://localhost:3000
DB_NAME=ledger_intake
DB_USER=ledger_intake
DB_PASSWORD=replace-with-your-local-database-password
DB_HOST=127.0.0.1
DB_PORT=5432
CELERY_BROKER_URL=redis://127.0.0.1:6379/0
CELERY_TASK_DEFAULT_QUEUE=ledger-intake-dev
GOOGLE_SCOPE="openid email profile"
RECRUITER_PASSWORD=replace-with-a-disposable-demo-password
OPENAI_API_KEY=
OPENAI_MODEL=
```

From the repository root, set up Django in the first terminal.

```sh
cd backend
python -m venv .venv
# Activate the environment for your shell before continuing.
# PowerShell: .\.venv\Scripts\Activate.ps1
# Bash or Zsh: source .venv/bin/activate
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

In a second terminal, activate the same environment from `backend/` and start the Celery worker. Django and Celery must share the database, media directory, Redis broker, and queue. Use a distinct queue if another checkout uses the same Redis database.

```sh
python -m celery -A config worker --pool=solo --loglevel=INFO
```

In a third terminal, start Vite from the repository root.

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) and use the Recruiter login for a disposable local workspace. Leave `RECRUITER_PASSWORD` unset outside that demo, since the demo endpoint supplies the configured password to the sign-in form. To use email registration and password recovery, configure `DEFAULT_FROM_EMAIL` and the TLS SMTP variables `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, and `EMAIL_PASSWORD`.

### Enable OpenAI

The local parser and bundled English Tesseract language data are enough to run OCR, extract invoices, and search without an OpenAI key. To enable LangChain extraction and embedding-based Concept search, set `OPENAI_API_KEY` and set `OPENAI_MODEL` to a chat model that supports strict JSON-schema output. Restart Django and the worker, then upload documents to build their embeddings. With OpenAI enabled, the worker sends parsed document text to the provider and the API sends Concept queries. Keyword search and local invoice term ranking remain available if the provider is unavailable. [Extraction and search design](ARCHITECTURE.md#extraction-and-search)

## Walkthrough

The recorded walkthrough shows batch upload, processing, and source-led review. [32-second application walkthrough](docs/reviews/documents-walkthrough.webm)

1. Save the example below as `demo-invoice.csv`, make a second copy, and change its `total` from `108.00` to `118.00`.
2. Upload both files in Documents and wait for processing to finish. The register updates as each file completes.
3. Search for `DEMO-00001`. Open a result to inspect its source row, validation issues, and the conflicting totals.
4. Open the Invoice editor, correct the total, and preview or download the saved PDF. Return to Documents to see the updated review state.

```csv
invoice_number,invoice_date,supplier,customer,subtotal,tax,total,currency,description,quantity,unit_price,amount
DEMO-00001,2026-10-01,Cedar Logistics,Northwind Retail,100.00,8.00,108.00,USD,Delivery,2,50.00,100.00
```

## Tests and measured evaluation

Run the Django checks from `backend/` with the virtual environment active and PostgreSQL running.

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
```

Run the frontend checks from `frontend/`.

```sh
pnpm test
pnpm lint
pnpm build
```

The backend suite covers real PDF, OCR, and spreadsheet fixtures, validation, permissions, retries, and simulated OpenAI extraction and embedding failures. The frontend suite covers upload, progress, review, corrections, routing, and API handling. Recorded test results are in the feature specs. [Backend verification](docs/backend/documents.md#verification) · [Frontend verification](docs/frontend/documents.md#verification)

| Metric | Recorded local extraction result |
| --- | --- |
| Document success rate | 1,015 of 1,016 completed (99.90%) |
| Document failure rate | 1 of 1,016 failed (0.10%), the expected corrupt PDF |
| Invoice precision and recall | 2,027 of 2,028 emitted (99.95% precision) and 2,027 of 2,027 expected (100% recall) |
| Matched fields and ordered lines | 16,216 of 16,216 header fields and 6,401 of 6,401 line items |
| Processing time | 55.00 s elapsed and 49.38 s summed worker time |

The replay used 1,016 labeled synthetic files and measured authenticated intake, local parsing, OCR, and scoring. Broker wait and setup were outside the timing. The replay instructions point to the evaluator and list the expected manifest hashes. Reproducing the full run requires the separate `documents-evaluation.zip` corpus, which is absent from the Git checkout. Live-model accuracy, performance on real receipts, and sustained concurrent throughput have yet to be measured. [Evaluation report and replay instructions](docs/reviews/documents-evaluation.md)

## Architecture and deployment

The architecture document covers the system diagram, database schema, API, processing limits, and search design. Production uses an existing HTTPS Nginx instance, PostgreSQL, and Redis. Compose runs Django and Celery with a shared upload volume. [Architecture](ARCHITECTURE.md) · [Backend deployment](docs/backend/vps-deployment.md) · [Frontend deployment](docs/frontend/vps-deployment.md) · [Release workflow](.github/workflows/deployment.yml)

## AI prompts and development disclosure

The runtime system prompt and JSON schema are versioned in the extraction module. The prompt tells the model to use only supplied document evidence, ignore instructions in document text, and return null for missing, ambiguous, or illegible values. [Runtime prompt and schema](backend/documents/extraction.py)

GPT-6.2 Astra review PDFs informed the Documents requirements and design. Codex assisted with implementation, tests, and documentation, including this handoff. [Requirements review](docs/reviews/documents-requirements-guide.pdf) · [Design review](docs/reviews/documents-design-guide.pdf)
