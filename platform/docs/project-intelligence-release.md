# Unified Fluxera Project Intelligence Workspace

## Release scope
An additive upgrade to the existing Fluxera platform. Public engineering calculators, marketplace, tender intelligence, membership, existing report orders and authentication remain in place. The private workspace is available at `/project-intelligence/`, from the Command Center and signed-in account/workspace menus. It is non-indexable.

### Project lifecycle
An authenticated customer creates an account-owned project (maximum 50 including archived projects), records requirements, engineering and economics assumptions, pins a current published/verified tender or enters a source, compares two written supplier quotations, records the seven evidence gates, and exports a consolidated CSV or printable HTML brief. Inputs and decisions persist across devices. Save operations use optimistic revisions. Changed assumptions reset the decision. A recorded decision is a customer preliminary screen, not approval. Archive is reversible and does not remove orders or evidence. Local six-input sizing drafts can be imported explicitly. No fabricated price, supplier or evidence is supplied.

### Commercial workflow
A signed-in customer confirms the exact limited shared scope and requests a non-binding professional review quotation. One quote request per project revision; retries are idempotent. The existing Revenue administration queue issues an exact INR total, terms and validity date. The customer accepts the exact quote in My orders. A configured verified merchant link or independently verified offline receipt may be used under the existing payment controls. The project-specific administrative delivery queue requires paid status, actual written findings, reviewer and evidence reference. Customers can read/export the delivered findings; refunded orders lose access. The private project contents are not automatically disclosed to the reviewer: additional project evidence must be agreed and shared by the customer. The quoted scope, not a full immutable private-project snapshot, is saved in the order.

This is a scoped human review service, not automated professional certification or a substitute for a qualified engineer. No automatic checkout, document upload or independently verified supplier recommendation is implied. Hourly dispatch, battery life, tender eligibility and other specialist tools remain accessible through existing engineering routes; annual economics and two-quote screening are directly integrated in this workspace. No new dependencies.

### Additive migration
`0013_project_intelligence.sql` adds `project_workspaces` and `project_order_accounts`, indexed by authenticated owner. Existing premium order table is reused with logical service SKU FE-PI-REVIEW through a private mapping; project services cannot grant a report download or monitoring entitlement. The encrypted recovery snapshot registry now includes both tables, with previous 0010/0011 snapshots still recognized. Migration deployment must precede application requests.

### Release gates
- TypeScript and existing Python/worker/revenue/membership/engineering/regression suites.
- New isolated project intelligence tests: input validation, formula benchmark, authorization and account separation, stale writes, no unverified tender pin, exact scope, idempotency, quotation acceptance, independent receipt confirmation fixture, paid-only delivery, refund revocation, archive/restore, recovery registry.
- Production noindex, static assets, CSP, prior chunk compatibility, premium PDFs stay private.
- Real payment provider configuration and actual merchant transaction/refund reconciliation, hosted recovery exercise on current release, independent engineering review, and real customer UAT are external commercial gates; isolated tests are not proof those have passed. Until fulfilled, market as preliminary engineering decision support and accept quotation requests, not certified designs or guaranteed live automated checkout.
