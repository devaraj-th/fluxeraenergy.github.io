# Engineering assurance release — 2026-12-26.2

## Scope and release gates
This release is an engineering screening product, not a certified design, bid opinion, safety approval, warranty prediction or investment recommendation. All actual supplier quotations, contract tariffs, site conditions, operational profiles and OEM curves must be supplied and reviewed; example assumptions are labeled. No change to schema, membership entitlements, payments or authentication is required; report SKU identity remains stable. Private report assets use a new versioned object key so previously purchased entitlement resolves to edition 2.1, not a cached edition 2.0. Retain earlier release for rollback. Notify prior purchasers of the correction separately.

## Changes
- Annual financial dispatch: charging hours = AC discharged MWh / (AC-to-AC RTE × charge MW); reject any repeated 24-hour cycle with combined charge and discharge hours >24. Explicit charging MW; no multi-day extrapolation.
- SECI: Amendment 01, Tier VI >5,000–10,000 MWh, technical 2,000 MWh, MAAT ₹5,580 crore, working capital ₹4,650 crore; confirm live issuer package, current mode, extensions and every gate. Two 25-page revised private dossiers add a methodology and evidence annex; NGEL restricted docs remain unreviewed.
- Sizing: net AC delivery plus external load, SOC window, one-way efficiency, EOL/site retention and margin, PCS derating and downstream efficiency, rounded module counts. CAPEX based only on entered rates. This is a preliminary planning method; IEC applicability and licensed clause compliance are not asserted.
- Hourly simulation: signed AC MW, tariff per hour, 8,760 or an exact repeating subperiod, DC SOC, non-simultaneous charge/discharge, start at minimum SOC, capacity loss at annual boundary, separately purchased standby auxiliaries, annual energy/cost/NPV/IRR/LCOS and unmet dispatch. No optimizer; no free usable initial energy; profile repeats for each year. Pre-tax, unlevered; no demand charges, residual, augmentation restoration or debt.
- OEM mode: required exact vendor/model, revision/source and test conditions; custom EFC and calendar curves for LFP/NMC/sodium-ion. Monotonic piecewise linear interpolation, minimum retention across curves (SAM custom-curve approach); no extrapolation. OEM-supplied and independently verified curves are still required. Source links are not data libraries.
- Candidate standards register: jurisdiction, chemistry, case; explicitly pending verification, evidence references and declared status. Lithium-only references not automatically applicable to sodium-ion. Full IEC/BIS/CEA/UL and other required texts and actual scope must be reviewed by qualified parties.
- Source links and equations in UI and export CSVs; all routes retained.

## Benchmarks and acceptance
Automated test: tests/test_engineering_assurance.mjs, plus existing full release suite.
Independent Python Decimal reference: 408 MWh gross / (0.90 × 0.95 × 0.80 × 0.90); selected 5 MWh battery blocks; PCS 102 / (0.98 × 0.90) MW; 2.5 MW units. Hourly ideal 1 MW alternating charge/discharge yields 4,380 MWh annually with ₹2/₹5 tariffs, ₹13.14 million net operating cash before O&M and ₹3.14 million NPV with ₹10 million CAPEX, discount zero. Tests cover losses, SOC caps, clipping, no free energy, degradation, curve coverage and mandatory evidence. Independent arithmetic is not an independent professional review.

Outstanding external gates:
1. SAM executable / PySAM benchmark with matched battery energy boundary, availability, tariffs, duty cycle, loss model, discount, replacements and no tax/debt; compare annual delivered MWh, charge MWh, SOC trajectory, cash flow, NPV and LCOS against agreed numerical tolerance. Investigate every discrepancy; no claim of same result without execution.
2. OEM datasheets and authorized numeric cycle/calendar datasets with conditions, traceability, warranty restrictions, model revision and vendor-confirmed fit.
3. Licensed standard clause mapping with dated applicable edition, local adoption / effective date, contractual requirement, acceptance criteria, test report and accountable engineer.
4. Independent qualified engineer review: meter boundary, power & energy capability, auxiliaries, temperature, reactive power, protection, fire safety, warranties, actual site data and restricted issuer documents.
5. Customer UAT: actual project inputs, quote and source matching, tender bid checklist, download and entitlement, desktop/mobile operation, signed acceptance and issue register. Do not mark passed until reviewers actually sign.
