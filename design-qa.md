# Documents design QA

final result: passed

Compared the proposed Cedar Logistics layout on page 5 of the [design guide](docs/reviews/documents-design-guide.pdf) with the same report, selected source and pre-classification state in Chrome. The guide supplies a content-area mockup. The implementation capture comes from a 1440 × 960 workspace with the sidebar cropped from the comparison. Both content regions were scaled to the same width. [Side-by-side capture](docs/reviews/documents-qa-comparison.png)

- **Hierarchy and spacing.** The initial layout pushed the PDF/Excel mismatch below the fold. The revised layout keeps the current invoice and conflict to the left and the selected source to the right. The match and acknowledgement disclosures follow the open issues.
- **Mobile.** At 390 px, the register keeps the filename, processing state, result count and action in view. The first mobile detail pass buried classification below the results and source controls. The revised view gives page 24 and its decision priority and moves the other results below. Both views fit without horizontal page scrolling.
- **Type and color.** The detail uses the workspace Geist type, green actions, amber review markers and destructive failure styling. Status text identifies the state independently of color. Verified the stable light and dark views. The dark heading and card resolve to `oklch(0.985 0 0)` and `oklch(0.205 0 0)`.
- **Evidence and copy.** The earlier mockup uses a typeset excerpt. The implementation displays live extracted page text, an original PDF action, and page traversal. The selected item shows Pages 1–24 and the whole-document counts reflect all 200 pages.
- **Interaction.** The Compose browser run exercised batch progress and final outcomes, original access, classification, comparison values and acknowledgement, correction with return to the same row, plus retry when the broker was restored. Keyboard testing opened the row action menu, dismissed its confirmation with Escape, and restored trigger focus. Screen-reader sessions remain unverified. [Recorded walkthrough](docs/reviews/documents-walkthrough.webm)
