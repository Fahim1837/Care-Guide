# Documents evaluation replay

The [requirements guide](documents-requirements-guide.pdf) includes the original measurements and the evaluator as PDF attachments. The [labeled corpus](../../sample-data/documents-evaluation.zip) contains the 1,016 synthetic inputs and all three original manifests.

## Reproduce the local run

1. Extract the corpus to a directory such as `path/to/corpus`.
2. Open the PDF Attachments panel, save `evaluation-runner.py.txt`, and rename it to `evaluation-runner.py`.
3. From this repository's root, activate the backend environment and run the evaluator with a new output directory. Tesseract must be on PATH or provided using `--tesseract`.

```sh
python path/to/evaluation-runner.py --dataset path/to/corpus --output path/to/new-output
```

The evaluator uses a fresh database, uploads through the authenticated DRF test client and runs the real worker task with local extraction and OCR. Timing covers multipart intake, parsing, OCR and scoring. Broker wait and setup are outside that measurement.

| Manifest | SHA-256 |
| --- | --- |
| `manifest.json` | `9a063529d18eb0d96cbb24b4ed7fc4c12be623b1add9b9637b79eeb6f69c79d7` |
| `extended/manifest.json` | `182c3088dd44d7d58b863f579fedd2e023da509c493d0af0d83626595db2148e` |
| `report-book/manifest.json` | `8bb93fda56a51d124272e6f71175d8031df6db97748e73129249a548f8645347` |

## Implementation replay

| Measure | Result |
| --- | --- |
| Completed files | 1,015 of 1,016 |
| Expected job status | 1,016 of 1,016 |
| Invoice precision and recall | 2,027 of 2,028 emitted (99.95%) and 2,027 of 2,027 expected (100%) |
| Matched invoice headers | 16,216 of 16,216 |
| Matched ordered lines | 6,401 of 6,401 |
| Elapsed and summed worker time | 55.00 s and 49.38 s |

Replaying from the packaged ZIP produced identical status, invoice, header, and line counts in 53.45 s, with 44.76 s summed worker time.

The expected corrupt PDF failed. The extra record remains the Cedar report opening section, which an operator can exclude after reviewing page 24. The PDF, PDF copy, matching CSV, and conflicting XLSX reproduced the expected comparison types. Documents detail, Invoice detail and the Invoice review queue all agreed that the PDF needed review.

## Search probes

Five Django test-client reads per query on the same 1,016-file corpus, with a page size of 100. Success means the labeled target was on the first page or the unrelated query returned zero results. These are exploratory probes on a synthetic corpus.

| Mode | Query | Expected first-page result | Outcome | Median |
| --- | --- | --- | --- | --- |
| Semantic | computer | Sample PDF with “Laptop stand” | Miss, 256 matches | 68.7 ms |
| Semantic | notebook | Same sample PDF | Miss, 256 matches | 66.8 ms |
| Semantic | portable computing device | Same sample PDF | Miss, zero matches | 24.4 ms |
| Keyword | Laptop stand | Same sample PDF | Hit | 130.4 ms |
| Keyword | Invoice index | Cedar Logistics report | Hit | 79.4 ms |
| Semantic | apricot nebula 8xqq | Zero matches | Hit | 39.6 ms |

Live-model accuracy and latency, real-receipt coverage, sustained concurrent throughput, mid-task worker restart recovery, and deployment restore and HTTPS evidence remain open. The local corpus repeats several templates, so these extraction scores measure this labeled workload.
