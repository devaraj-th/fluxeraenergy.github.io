# Daily Fluxera editorial operations

The public production Site remains at https://fluxeraenergy.com. Use its owner-authorized hosted MCP connection to list editorial records and publish original sourced research/news and active BESS tenders without redeploying or exposing private records. Never include passwords or tokens in source, prompts, logs or content. Tool schema and owner checks: worker/index.mjs. No guest or ordinary buyer publishing permissions.

Each daily run:
- List existing public editorial records before writing and use a stable idempotency key for retries. For tenders use issuer and official tender reference; check latest amendments and deadline. Do not invent open tenders or duplicate them.
- Research primary sources (SECI, NTPC, CPPP, state utilities, CEA and reliable official global sources). Write one original buyer-focused BESS article with source URLs and uncertainty; publish to Research or News. Publish newly verified open tenders, their official source, reference and deadline, and an actionable tender analysis (scope, stated MW/MWh, qualifications, bid security, warranty, risks and questions; distinguish missing information). Use plain text and clear headings, report links to public section and record title.
- Read back the published records. If authorization is unavailable, return complete draft content and a precise blocker, without bypassing security. Do not claim publication without readback.
- Identify a useful commercial/UX improvement. Stage/test code on a separate development branch for review; do not silently merge into the frozen v1.0.0 GitHub production-platform branch or replace the live site. Keep the Fluxera visual identity, data privacy and honest positioning.
- Return a concise daily report of content and URLs, tender findings, tests, commercial improvements and next action. Target the requested 06:00–08:00 IST work window; prioritize verified work rather than claiming a guaranteed two-hour runtime.
