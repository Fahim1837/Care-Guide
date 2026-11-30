# Documents test files

These fixture files are copied byte-for-byte from the reference Care Guilde dataset. Sign in, open Documents, choose a file, and select Upload. Run the processing worker for uploads to progress beyond Queued.

| File | What to check |
| --- | --- |
| 01-sample-invoice.pdf | PDF text extraction, source details, and invoice preview |
| 02-pdf-duplicate.pdf | Duplicate comparison after the first invoice finishes |
| 04-two-page-invoice.pdf | Viewing source positions across PDF pages |
| 05-matching-register.csv | Matching invoice values across PDF and spreadsheet |
| 06-conflicting-register.xlsx | Spreadsheet processing and differing invoice fields |
| 08-invoice.jpg | OCR using Tesseract |
| 12-corrupt.pdf | Failed status and retry handling |
| Cedar-Logistics-2026-Report-Book.pdf | Large report ingestion and source positions 1–200 |

Try the small PDF, CSV, and XLSX first. Upload the report separately so its progress is easy to follow.
