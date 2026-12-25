# Fluxera Energy — first commercial execution sprint
Date: 25 December 2026 (IST). Scope: the existing six-module public app, not the legacy website. Development changes are staged for founder review; no pricing activation or outreach.

## Verified baseline and functional audit
Public page inspection of https://fluxeraenergy.com/ and all six catalogue routes verified the new layout and real catalog data following today's editorial writes. The authenticated editorial connector read back 2 tenders, 5 research records (3 new), and 1 existing news brief. Marketplace, Recycling and Companies had 0 reviewed listings. No visitor count, paying customer count, revenue, or production lead inventory was examined or claimed.

| Component | Working public capability / source evidence | Commercial gap | Acceptance / next work |
|---|---|---|---|
| Tenders | Search/filter, source links, detail, guest saved | Previously no real tenders; date status and outbound alerts not implemented | Real records published; stage expiry status & filters with IST cutoff, source display, request tailored analysis. Subsequent amendment updates and alert delivery need authenticated, tested implementation. |
| Research | Original article cards, text downloads, source metadata, detail | No report checkout or entitlement; no tailored request surface | Three samples published; stage tailored request CTA, copyable record link and section metadata. Measure demand before paid reports. |
| News | Category filter, source-linked content | Low inventory, no delivery channel | Stage intelligence-interest CTA; add relevant fresh news when verified; newsletter interest is NOT delivery. |
| Marketplace | Catalogue, product comparisons, supplier submission, workspace RFQs in code; live catalogue empty | No actual supply or buyer/supplier verification, no guaranteed responses | Stage procurement request even when empty; invite genuine opt-in suppliers and review evidence before publishing. Test signed-in workflow in safe environment. |
| Recycling | Service category, listings, enquiries in code; live empty | No actual providers or authorization evidence, no matching/transport capability | Stage battery type, volume, region and service prompt; manually check registration and authorization. Only discovery and consentful matching; no waste handling or compliance certification. |
| Companies | Directory, listing submission, enquiries in code; live empty | No verified company profiles or company claim workflow | Stage listing-interest form; build profile evidence and owner-confirmation process. |
| Workspace | Saved items and roles, requests, alerts preference, submissions in source | Third-party sign-in required; notification delivery absent | Test in local production-like role simulation; do not create fake live submissions. |
| Admin | Protected content moderation, user roles, newsletter interest, enquiry statuses, survey export, logs | No revenue ledger or conversion measurement | Stage owner-only aggregates of existing survey opt-ins & enquiries by section; users/traffic conversion denominator unknown. No PII fetched during public audit. |

## Today's 3 report products (published as free samples, not paid orders)
1. SECI ESS-V 16 GWh bid-readiness: connectivity, lifecycle performance, conditional funding, security and evidence checklist. https://fluxeraenergy.com/research/ ; https://www.seci.co.in/tender-details/Ymtx
2. Supplier readiness: SECI empanelment tier selection, fee and qualification evidence, offline-only submission. https://fluxeraenergy.com/research/ ; https://www.seci.co.in/tender-details/Ymt_
3. BESS bid normalization: hypothetical example, DC vs AC boundary, lifecycle, warranty and acceptance-test checklist. https://fluxeraenergy.com/research/
No paid product/payment infrastructure exists yet. Test research demand with a follow-up request, a sample and an owner-approved custom scope.

## Supplier onboarding (draft playbook; do not contact or register third parties without permission)
- Start with 10 genuine energy storage OEMs/integrators/PCS suppliers and 5 recycling businesses. Use official corporate websites and relevant public registry evidence as research leads, not blanket verification.
- Ask consenting companies to claim/submit their profile, company name, category, public website, region and public business contact; obtain authority to list details.
- Marketplace listing criteria: product name/model, chemistry, use case, MW/MWh or electrical specifications as applicable, official datasheet source, warranty basis, geography, availability confirmed by supplier. Do not invent stock, prices or capacity.
- Recycling listing criteria: regional scope, services, battery chemistry/type, accepted feedstock, official registration/authorization evidence and expiry date, contact route. Do not treat web marketing claims as legal compliance. Verify relevant registrations with applicable official authorities before representing authorization.
- Review evidence and privacy before publication; verification independent of commercial membership. Keep internal evidence private, confirm permission to publish each company or product detail. Review stale listings periodically.
- Follow up only on opt-ins or founder-approved outreach recipients. Track requested/reviewed/matched/responded outcomes; a recorded survey is not yet a qualified lead.

## Customer interview script (draft for founder approval)
Ask 10 interviews across BESS developers, EPCs, suppliers and recyclers; do not present hypothetical pricing as active.
1. Describe the last tender or procurement decision you made; what was hardest?
2. Where do you discover active opportunities, and how do you verify amendments?
3. What technical/commercial risks take the most engineering time?
4. How much time or internal cost goes into a bid review? What makes an external report credible?
5. Walk through how you find and compare suppliers or recyclers; where does the workflow fail?
6. Would this sample report materially improve your decision? Which specific sections are missing?
7. Would you prefer a one-off decision report, recurring alerts, or private workspace? Why?
8. If a custom report met the agreed scope, what budget range and purchasing approval would apply?
9. Would you be willing to test a pilot with one non-confidential tender or anonymized RFP? What success criteria?
10. Ask explicit permission for follow-up. Record date, role, pain, evidence of willingness to pay and agreed next step. No spam or fabricated interviews.

## Revenue experiment
Free sample → consentful tailored-research request → scope/discovery call → owner-approved quote and invoice → work delivery → repeat engagement. Proposed report price INR 4,999 is a hypothesis, not public pricing. Define service scope and acceptance criteria before selling; confirm tax, invoice and payment/consumer disclosure requirements with qualified advisers. No payment charges or commitments without founder approval.

## Development changes staged
- Section-specific commercial calls to action and private consent-based requests reuse existing survey API; no new personal data fields, no customer messages sent automatically.
- Tender status: current / due today / passed / unknown with IST date and explicitly known cutoff; no automatic data deletion; date status is not independently reverified procurement status.
- Shareable query links resolve only existing published record through catalog API; section SEO metadata and static sitemap (no private pages indexed).
- Owner-only growth overview aggregates opt-ins by website source and existing enquiries, not qualified leads or revenue.
- All local tests and build need to pass before production approval. Existing GitHub production-platform remains frozen, no change to production data schema.
- Known additional launch gates: reliable live amendment updates, supplier inventory consent, consentful delivery integrations, durable notification queue, backup/restore tests, loading/accessibility testing, privacy/legal review, verified payment entitlements/invoicing and independent security review. Do not equate readiness with security certification or first customer.
