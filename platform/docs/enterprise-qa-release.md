# Enterprise quality release — 26 December 2026
Scope: existing production platform, same custom domain and data. Isolated automated tests are not external certification or production load measurements.

## Release changes
- Public catalogue/search exclude internal owner IDs, keep draft/demo and paid module restrictions; bounded pagination, stable sort, safe alias lookup.
- JSON content-type, bounded payload and webhook shape checks; consent validation for new visitor-survey entry pages.
- Per-document CSP SHA-256 hashes replace unsafe-inline for scripts; inline styles and WebAssembly remain allowed for existing functionality. Private API responses are noindex.
- Retain only immutable JS/CSS from two verified previous versions to reduce outdated-session asset failures; never carry old HTML or private report data.
- Catalogue progressively renders 12 cards with visible total, Show more/Show all; search requests ignore stale responses; additional search navigation and keyboard modal improvements.

## Verified before release
- TypeScript and all 20 JavaScript suites, five Python tests, production build passed.
- 500 synthetic catalogue rows paginated without gaps or duplicate IDs; invalid queries, publication privacy, consent and payload bounds tested.
- 3,000 in-process SQLite requests at concurrency 30: 0 failures, p50 10.45 ms, p95 15.51 ms, p99 18.50 ms. Additional 500 at concurrency 20: 0 failures. These are local fixture timings, not hosted capacity.
- Actual packaged Worker: 29 static routes and HEAD responses, 22 dependency assets, 226 inline script hashes, 34 previous-version chunk comparisons, no missing assets; private PDF paths unavailable.
- Managed preview: homepage sizing handoff gave 40 MWh AC and 61.404 MWh DC; catalogue paging 12 → 24 → all 64 preview entries (preview-only synthetic supplier records); no real customer submissions.
- Two existing 24-page privately delivered premium reports preserved in deployment artifact.
- Same-provider encrypted production recovery checkpoint created and checksum verified across 28 business tables. Isolated synthetic checkpoint restore/tamper tests passed; actual production restore/failover and independent off-provider backup remain unvalidated.

## Strict external commercial gates remain open
- Merchant test/live payment credentials and real end-to-end merchant validation are not configured/completed; simulated payment verification and refund tests passed.
- Independent security/engineering assessment, provider-authorized hosted load test, hosted restore drill, real customer UAT, physical device/assistive-technology accessibility validation remain outstanding.
- OCR fixture tests validate conservative extraction only; representative customer scanned documents/complex tables require engineering acceptance.
No external-ready score has been manufactured and no payments or orders were created.
