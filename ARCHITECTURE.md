# Ledger Intake architecture

Ledger Intake turns uploaded financial documents into searchable invoice records. Django records the original and the job, Celery performs parsing and extraction, and a React workspace lets reviewers trace each result back to its source.

## System diagram

```mermaid
flowchart LR
    Browser["React workspace"] -->|HTTPS| Nginx["Nginx"]
    Nginx -->|Static assets and SPA fallback| Dist["Vite build"]
    Nginx -->|/api/| API["Django REST Framework"]
    API -->|Metadata, status, review and search| DB[("PostgreSQL")]
    API -->|Store and serve originals| Media[("Shared upload volume")]
    API -->|Publish jobs after commit| Redis["Redis broker"]
    Redis --> Worker["Celery worker"]
    Worker -->|Read and clean up originals| Media
    Worker -->|Persist results and progress| DB
    Worker -->|Scan pages and image frames| OCR["Pillow and Tesseract"]
    Worker -->|Optional extraction and source embeddings| OpenAI["OpenAI via LangChain"]
    API -->|Optional Concept query embedding| OpenAI
```

React Router provides direct links to Documents and Invoices. TanStack Query polls active jobs and refreshes the relevant views after edits. Django REST Framework validates requests and scopes records to the signed-in account. PostgreSQL stores job state and results, so the UI can read progress through the API while Redis carries task messages. The API and worker use the same database, queue, and media storage. In production, Docker Compose starts Django under Gunicorn and a Celery worker with concurrency set to one. Nginx, PostgreSQL, and Redis run on the VPS outside the application Compose project. [Compose config](docker/docker-compose.yml) · [Deployment topology](docs/backend/vps-deployment.md)

## Processing and review

1. **Accept and queue.** The API validates a multipart batch of 1–20 files, up to 100 MiB per file and 200 MiB per batch. It stores each original, creates a queued Document and Event, and publishes one task per file after the database transaction commits. The response is `202 Accepted`.
2. **Read and preserve source positions.** The worker claims the current attempt and reports progress as it reads pages, frames, or rows. It preserves the extracted text and original labels for review.
3. **Extract and validate.** The worker groups source units into invoice candidates, produces structured data, and validates required values, date and currency formats, and numeric bounds. Decimal arithmetic checks quantity times unit price, line amounts against subtotal, and subtotal plus tax against total. Differences greater than one cent raise issues.
4. **Commit and review.** Sources, invoices, and completion are written in one transaction. Document detail and the Invoice register use the same review rules. Cross-source comparison pairs owned records by normalized supplier and invoice number and shows differing fields beside their source locations. This supports PDF-to-PDF duplicate checks and PDF-to-spreadsheet reconciliation.
5. **Correct or acknowledge.** The Invoice API checks the current revision before saving edits, revalidates the invoice, and refreshes search data. An acknowledgement applies to the current evidence for both invoices. Changing compared evidence reopens review. Reviewers can exclude and later restore sections that are not invoices while retaining the source.

| Input | Parser and evidence retained |
| --- | --- |
| Digital PDF | PyMuPDF reads text and reconstructs recognizable invoice tables. It labels each source with its page number and can group consecutive pages into an invoice. |
| Scanned PDF, JPG/JPEG, PNG, TIFF/TIF | PyMuPDF rasterizes PDF pages that need OCR. Pillow corrects orientation and prepares grayscale, contrast-adjusted images for Tesseract through `tesserocr`. Multi-frame images are read frame by frame. |
| XLSX and XLS | openpyxl reads XLSX in read-only mode. xlrd reads XLS. Both iterate worksheets and label extracted rows with their sheet and row number. |
| CSV | Python's CSV reader handles UTF-8 files, detects common delimiters, and labels source rows. |

The parser caps PDFs and image files at 3,000 pages or frames, image frames at 30 megapixels, sheets at 100,000 rows, and expanded XLSX archives at 256 MiB. The PDF page limit accommodates the brief's roughly 1,000-page input size. A damaged, encrypted, oversized, or unreadable input can fail with guidance in document activity. When the broker is unavailable at submission or processing fails, the original stays available. Retrying a failed job increments the attempt and reuses that original. Attempt and status checks keep stale jobs from committing results. [Parsing implementation](backend/documents/parsing.py) · [Celery tasks](backend/documents/tasks.py) · [Validation and comparison rules](backend/documents/validation.py)

## Extraction and search

The local extractor recognizes invoice labels and table rows. It emits JSON with `invoice_number`, `invoice_date`, `supplier`, `customer`, `subtotal`, `tax`, `total`, `currency`, and `line_items`. Each line carries `description`, `quantity`, `unit_price`, and `amount`. Scalar fields are strings or null, and missing line items use an empty array.

When configured, LangChain calls OpenAI with a strict JSON schema and ordered chunks of up to 12,000 characters per invoice candidate. The prompt limits extraction to supplied evidence and directs the model to return null for unsupported or uncertain values. The merge keeps repeated lines in source order and leaves conflicting header values unset. If a provider call fails, the worker records the fallback and uses local extraction for the affected and remaining candidates in that document. [Runtime prompt, schema, and merge](backend/documents/extraction.py)

- **Keyword** filters case-insensitively across document names, extracted source text, and stored invoice fields.
- **Concept** combines local invoice term ranking with embeddings when configured. The worker chunks source text into spans of up to 1,600 characters, embeds them with `text-embedding-3-small`, and stores normalized 256-dimensional vectors with character offsets. The API embeds the query and ranks owned document candidates by their best matching source chunk or invoice terms. Source matches identify the page or row and include an excerpt. Local term ranking remains available for older records and provider failures. [Embedding storage](backend/documents/embeddings.py) · [Search implementation](backend/documents/views.py)

## Database schema

```mermaid
erDiagram
    USER ||--o| EMAIL_VERIFICATION : verifies
    USER ||--o| GOOGLE_IDENTITY : links
    USER ||--o{ DOCUMENT : owns
    USER ||--o{ INVOICE : owns
    USER ||--o{ DELETION_JOB : requests
    DOCUMENT ||--o{ SOURCE : contains
    DOCUMENT ||--o{ EVENT : records
    DOCUMENT |o--o{ INVOICE : supplies
    INVOICE ||--o{ COMPARISON_DECISION : left_invoice
    INVOICE ||--o{ COMPARISON_DECISION : right_invoice

    USER {
        uuid id PK
        string username
        string email
    }
    EMAIL_VERIFICATION {
        uuid id PK
        uuid user_id FK
        string browser_digest
        string code_digest
        string link_digest
        datetime sent_at
        int attempts
    }
    GOOGLE_IDENTITY {
        uuid id PK
        uuid user_id FK
        string subject UK
    }
    DOCUMENT {
        uuid id PK
        uuid owner_id FK
        string name
        string file "Storage path"
        string kind
        string status
        int progress
        int attempt
        text error
    }
    SOURCE {
        uuid id PK
        uuid document_id FK
        int position
        string label
        text text
        string embedding_model
        json embeddings
    }
    INVOICE {
        uuid id PK
        uuid owner_id FK
        uuid document_id FK "Nullable for manual invoices"
        string name
        string purchase_order
        date end_date
        string source
        string identity
        json data
        json issues
        boolean review
        string classification
        int revision
        json search_vector
    }
    EVENT {
        uuid id PK
        uuid document_id FK
        string kind
        text message
        json details
    }
    COMPARISON_DECISION {
        uuid id PK
        uuid left_id FK
        uuid right_id FK
        string version
        json evidence
    }
    DELETION_JOB {
        uuid id PK
        uuid owner_id FK
        string status
        json targets
        json files
        int deleted
        int skipped
        int cleanup_failures
        text error
    }
```

The diagram shows application relationships and the main processing fields. All application models use UUIDv7 primary keys and creation and update timestamps. Source position is unique within a document. Comparison decisions are unique for the ordered pair and evidence version. Manual invoices can have a null document foreign key. Document deletion cascades to linked records, and the deletion job tracks original-file cleanup. Deleting an individual invoice preserves its original upload. [Document models](backend/documents/models.py) · [Authentication models](backend/authentication/models.py) · [Shared model fields](backend/config/models.py)

## API and workspace

| Entry point | Purpose |
| --- | --- |
| `POST /api/documents/` | Accept a multipart batch in repeated `files` fields and return job summaries. |
| `GET /api/documents/` | List, filter, and search the account's documents. Use `q` with `mode=keyword` or `mode=semantic`. |
| `GET /api/documents/{id}/` | Read progress, results, and activity. Supply a source position or label to read a specific source. |
| `GET /api/documents/{id}/file/` | Download the original upload. |
| `POST /api/documents/{id}/retry/` | Queue another attempt for a failed document. |
| `DELETE /api/documents/{id}/` or `POST /api/documents/bulk-delete/` | Queue document deletion, then poll `GET /api/document-deletions/{id}/`. |
| `GET /api/invoices/` or `POST /api/invoices/` | Read the register or create a manual entry. |
| `GET /api/invoices/{id}/` or `PATCH /api/invoices/{id}/` | Read the invoice or submit a correction, classification, or comparison acknowledgement. |
| `GET /api/invoices/{id}/preview/` or `GET /api/invoices/{id}/download/` | Render the saved invoice as an inline or downloadable PDF. |

The browser uses JWT access tokens for workspace calls. Owner-scoped lookups return `404` for resources outside the account, and stale revisions or comparison evidence return `409`. The React entry points are `/documents` and `/invoices`, with direct links to document evidence, invoice editing, and previews. [Authentication API](docs/backend/authentication.md) · [Documents API](docs/backend/documents.md) · [Invoice API](docs/backend/invoices.md) · [Frontend routes](frontend/src/lib/routes.ts)

## Deployment, security, and capacity

The production HTTPS proxy serves the React build and forwards `/api/` with `X-Forwarded-Proto`. Django enforces HTTPS in production. Access to originals goes through the authenticated API, and API and worker configuration stays server-side. OpenAI receives parsed text and Concept queries only when enabled. [Django settings](backend/config/settings.py) · [Nginx configuration](docs/frontend/vps-deployment.md#install-the-frontend-release)

Celery moves OCR and AI calls off the request path. One worker process consumes the configured queue in the default deployment. Additional workers would need access to the same PostgreSQL instance and upload storage, with queue and provider capacity sized for their load. Embeddings live in PostgreSQL JSON fields and the API scores filtered candidates in process. This keeps storage and deployment simple and makes search cost grow with the number of candidate chunks. Peak concurrency, roughly 1,000-page processing latency, live-model accuracy, and recovery from a worker restart during processing remain unmeasured in the recorded evaluation. [Measured replay and limitations](docs/reviews/documents-evaluation.md)
