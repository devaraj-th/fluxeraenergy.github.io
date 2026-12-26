# Fluxera Energy — MVP testing release

A clean, modular energy intelligence and B2B marketplace application. The legacy GitHub Pages site is preserved outside `platform/`; this app is the candidate replacement. Do not merge or route the custom domain until founder acceptance.

## Run the complete local MVP

Prerequisites: Node 22+ (npm), Python 3.12+, and optionally Docker Compose for PostgreSQL.

```sh
npm ci
pip install -r requirements.txt
npm run build
FLUXERA_DEMO=1 uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open http://localhost:8000. This quick-start uses SQLite and seed examples. The production-oriented PostgreSQL option is `cp .env.example .env`, replace the password with a strong URL-safe value, then `docker compose up --build`. Open localhost:8000. Docker and PostgreSQL were not available for execution in the development environment; the SQLite workflows were tested.

## Testing accounts

Create a buyer or supplier account with a **fictional email**. Demo admin: `admin@fluxera.test` / `FluxeraTest!2026` (only seeded with `FLUXERA_DEMO=1`; never enable demo mode or share these credentials on a public deployment). Private preview uses Cloudflare Workers/D1 because hosted Sites do not run Python or PostgreSQL. The same Next.js export calls the equivalent API. Its records are separate from local data.

## Modules

- Tenders: search/filter, category/location, detail, sources, saved items, alert preferences.
- News: editorial summaries, search, categories, sources and editorial moderation.
- Research: educational articles, structured metadata, text downloads, editorial moderation.
- Marketplace: product catalogue, specs, 2–3 listing comparison, supplier submission, RFQ.
- Recycling: service listings, enquiries, review.
- Companies: directory, profiles, submissions and enquiries.
- Account/workspace: role-based login, saved records, alert preferences, RFQs and listing statuses.
- Admin: create/edit/publish/reject records, verification, user roles, enquiry status, newsletter interest and audit trail.

## Test

```sh
npm run build
npm run check
python -m unittest discover -s tests -v
node tests/test_worker.mjs
```

The test suite exercises the FastAPI SQLite path and Worker/D1-compatible SQL via Node's SQLite adapter. The official PostgreSQL deployment, production load, accessibility audit and live data ingestion are not validated here.

## Launch gates

Use a non-demo database, seed a secure unique founder administrator via environment variables, configure an HTTPS reverse proxy, backup/restore, monitoring, external alert and newsletter integrations, email verification/password recovery, authorized source ingestion, real editorial review, file upload malware scanning, and expiry/retention checks. The app currently stores source/document URLs rather than binary uploads; payment and paywalls are intentionally absent. No actual tenders, supplier identities, business enquiries, or market figures are claimed. Demo entries are fictional. Research downloads are text, not premium PDF reports.

See `docs/` for product requirements, architecture, API, security, QA and release decisions. Product source lives on a testing branch; production hosting is not changed.

## Public domain release

Hosted production mode (`FLUXERA_DEMO=0`) is a separate Cloudflare Worker/D1 deployment, using Sites' verified ChatGPT identity rather than application passwords. `OWNER_EMAIL` is configured privately in hosting so the founder can open Administration after signing in with the matching ChatGPT account. There are no production default credentials. The one-time release transition archives explicitly labelled demo records, disables only the known test administrator, and publishes sourced original launch articles; no unclassified records or real accounts are deleted. Anonymous browsing remains public. Only reviewed tender/product/company records are published; no live tender scraping, real supplier inventory, email/newsletter delivery or payment integration. Visitors sign in with ChatGPT, and can choose the supplier role in the workspace. The local FastAPI demo remains available separately. The source transfer to the original GitHub repo needs write permission; the Sites source repository has version history.

### Visitor survey and public access
The public site is browseable and records can be saved locally without an account. An optional visitor survey on the home page and in navigation captures role, sector, interest and an optional challenge, and only collects contact details after affirmative consent. Survey submissions are persisted in the private database; the protected administration centre includes response review and CSV export. Interest submissions are not automated external enquiries, subscriptions or alert deliveries. Private workspace and administrative operations remain authenticated.

### Fluxera brand and GitHub production source
Official logo `public/fluxera.jpeg` is the original file from the existing website repository (`devaraj-th/fluxeraenergy.github.io`). Brand tokens are sourced from its stylesheet: navy `#031b2d`, deep navy `#010f1d`, primary blue `#0d6efb`, primary strong `#0b4fc9`, accent `#7cc4ff`, and light surface `#f4f9ff`. GitHub Pages is static; the production API and survey require backend hosting. Retain the current Pages branch until the custom-domain cutover is validated.

### Assisted marketplace RFQ pipeline

Visitors may submit buying requirements and seller registrations without creating
an account. A listing-specific quotation request records the selected published
marketplace record alongside the private request. Under **Administration → Buyer
& seller requests**, administrators can review a buyer's requirements, search
published products, manually shortlist suppliers, and record actual follow-up
and quotation progression. Keyword results are suggestions only; availability,
supplier verification, consent, and commercial terms must be confirmed manually.
No external notifications, payments, invoices, automatic introductions, or
supplier ownership transfers are triggered. Private contacts and notes never
appear in the public catalogue. Existing registered-user RFQs remain available
in their authenticated workspace.

Migration `0005_marketplace_matches.sql` adds two tables without modifying
existing records. The same schema is present in the local FastAPI backend.
Test with `node tests/test_marketplace_intakes.mjs` and `npm test`; all test
suppliers and quotations are isolated fixtures, never production inventory.

### Commercial workspace

Signed-in buyers can request a quotation directly from a published product,
company or recycling provider. The request explicitly authorizes sharing only
the subject and requirements with the assigned supplier. A listing without an
authorized supplier manager enters the administrator assignment queue. Buyers
see their own requests and indicative quotations; suppliers see RFQs explicitly
assigned to them, subject to current listing entitlement. Guest assisted requests
remain separate and private; a claim does not expose historical customer data.

Suppliers can request management of Fluxera-assisted marketplace listings. The
administrator must independently verify authorization before approving the exact
claim. Access can be revoked. Management does not transfer historical data or
administrative privilege; role changes and publication review remain separate.
Supplier-proposed summary and description updates require moderation and reset
the independent verification flag when applied. New listings still use the
existing submission and approval workflow.

Suppliers submit an indicative INR quote with tax treatment, delivery lead time,
validity, warranty and scope. Buyers may express non-binding interest or decline;
neither action creates a purchase, invoice, payment, or contract. Professional
service requests for tender intelligence, custom research, BESS bid evaluation,
supplier membership and recycling use administrator-entered indicative offers
and recorded fulfilment. Prices are not preconfigured. Fulfilment is not proof
of payment. External email notifications, automatic subscription entitlement,
accounting, merchant checkout, and payment reconciliation are not enabled.

Migration `0006_commercial_workspace.sql` adds six bounded tables. Run
`node tests/test_commercial_workspace.mjs` and `npm test` for authorization,
isolation, ownership, quote and service workflow regression. The production
release uses the existing D1 binding and hosted identities; test data belongs
only to isolated SQLite fixtures or the local preview. Back up production data
through the supported hosting administration tools before major changes.
