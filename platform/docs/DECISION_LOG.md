# Decisions

- Preserve prior site and custom domain on main; deliver `platform/` on a separate test branch.
- Use a Next.js static export as the responsive frontend; same-origin FastAPI with PostgreSQL for intended hosting, SQLite for local testing.
- Use a private Cloudflare Worker/D1 preview for immediate owner testing; this is a separate adapter and database, not production PostgreSQL.
- Seed only fictional clearly marked records; no unsupported live tender or company claims. No external delivery/payment or billing.
- Use original generated concept imagery (not a real installation). Use Fluxera text brand and a compact energy mark for the preview; final brand mark and palette subject to founder approval.
