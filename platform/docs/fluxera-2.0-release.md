# Fluxera Energy 2.0 — product experience release

## Scope
- Task-oriented homepage, responsive grouped navigation, brand-consistent page styles and source-linked publication styling.
- Interactive BESS sizing preview: visibly illustrative, editable 10 MW / 4 h defaults with six explicit assumptions. The handoff uses one-time browser session storage, not URL parameters or server persistence.
- Command Center: two workflows, expandable sizing stages, live AC/DC capacity comparison, project evidence, optional entered economics, quote evidence checks, CSV and printable HTML reports, explicit RFQ drafting using the existing consent flow.
- Marketplace: application-oriented discovery linked to existing catalogue filters, local quote comparison link, supplier/onboarding deep links; no new products, prices or stock assertions.
- Tender and research dashboards: count only non-demo verified published records returned by the actual API; date classification is based on published deadline, not proof that an issuer's tender is open.
- Workspace: explicit save/resume/remove of up to 20 local sizing drafts (six numeric inputs and timestamp/identifier only). No account sync. No private quotation, costs, project economics or contact information saved in that feature. Shared-browser warning shown.
- Premium order library continues to rely on existing server-checked entitlements and payment verification. No changes to price plans, access rules, database schema, RFQ routing, claims, or payment settings.
- Deferred loading of admin, report, engineering and commercial workflow components; those routes are still rendered as applicable by the app, with the prior server authorization checks.

## Local QA
The isolated preview (not production) was used to check:
- desktop first impression and navigation, disclosure open and Escape close;
- 12 MW × 4 h = 48 MWh AC and 73.684 MWh nominal DC from the example;
- explicit local save, workspace listing, resume and remove control;
- quotation deep link activates the quote comparison workflow;
- sodium-ion shortcut filters source-linked models;
- buyer deep link, form rendering and project-to-RFQ prefill without submission;
- tender dashboard empty-state (local demo records are deliberately excluded).
- printable HTML structure and escaping, numeric-only storage, and date counts checked in automated fixture tests.
- Final static-export homepage initially referenced JS/CSS gzip estimate was approximately 257 KB compared with 299 KB before the deferred-loading refinement in the same redesign. This is a build artifact metric, not network transfer, LCP, or production load measurement.

## Release gates still open
Independent engineering validation, live paid merchant acceptance, actual customer UAT, full physical mobile-device / assistive technology testing, measured real-user performance and production load tests are not implied by the preview and fixture passes. Review real data, verify all commercial terms, and retain human decision authority. No test RFQ/order was submitted to production.
