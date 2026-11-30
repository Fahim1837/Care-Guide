# Ledger Intake architecture

```mermaid
flowchart LR
    Browser["React workspace"] --> Nginx
    Nginx --> BrowserFiles["Vite build"]
    Nginx --> API["Django REST API"]
    API --> DB[("SQLite")]
    API --> Files[("Original files")]
    API --> Redis["Redis broker"]
    Redis --> Worker["Celery worker"]
    Worker --> Files
    Worker --> DB
    Worker --> OCR["Tesseract OCR"]
    Worker --> Model["Optional OpenAI extraction"]
```

Django and Django REST Framework provide authenticated endpoints, serializers, migrations, and administration. React Router manages deep links and TanStack Query refreshes active jobs and invalidates review data after changes. Celery with Redis keeps parsing, OCR, extraction, and document deletion off the request path. SQLite fits the single-instance deployment. The API and worker mount the same `/data` volume. Nginx serves frontend deep links and proxies API requests in the [Compose configuration](docker/docker-compose.yml). Production expects an HTTPS reverse proxy to set `X-Forwarded-Proto`.

## Core records

```mermaid
erDiagram
    USER ||--o{ DOCUMENT : owns
    USER ||--o{ INVOICE : owns
    USER ||--o{ DELETION_JOB : requests
    DOCUMENT ||--o{ SOURCE : contains
    DOCUMENT ||--o{ EVENT : records
    DOCUMENT |o--o{ INVOICE : supplies
    INVOICE ||--o{ COMPARISON_DECISION : left_record
    INVOICE ||--o{ COMPARISON_DECISION : right_record
```

- **Document** stores the file path, filename, media kind, attempt, progress, and processing status.
- **Source** stores extracted text and an original page, frame, or worksheet label. Positions are unique within a document.
- **Invoice** stores structured headers and line items in JSON, validation issues, search features, classification, and an optimistic revision. Manual records can exist without a document.
- **Event** records document processing and invoice corrections or classifications.
- **ComparisonDecision** stores the two invoice IDs, version hash, and evidence snapshot that the owner acknowledged. A change to the compared evidence produces a new version and reopens review.
- **DeletionJob** stores requested document IDs and counts for deleted, skipped, and failed cleanup operations.

Authenticated queries restrict documents, invoices, sources, comparisons and deletion jobs to the account. An upload records the original and publishes the processing task after commit. A completed attempt writes sources and invoices in a single transaction. An excluded source section stays in storage and can be restored. Deleting a document removes dependent records and schedules original-file cleanup.

Digital PDFs are parsed with PyMuPDF. Scanned PDF pages and images use Tesseract. XLSX uses openpyxl, XLS uses xlrd, and CSV uses Python's CSV reader. Validation checks required values, arithmetic, and disagreements across source records that share a normalized supplier and invoice number. Keyword search uses filenames, source text, and invoice data. Semantic mode ranks normalized terms with a small synonym map in an invoice search vector.

See the [Documents API contract](docs/backend/documents.md) and [Invoice API contract](docs/backend/invoices.md) for request shapes, response fields, and conflict handling.
