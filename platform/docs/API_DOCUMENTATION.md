# REST API

Interactive OpenAPI docs for FastAPI: `/docs`. Auth is same-origin cookie `fluxera_session` (HTTP-only, SameSite=Lax, Secure when configured).

- GET `/api/health`, `/api/session`, `/api/catalog/{kind}`, `/api/catalog/{kind}/{id}`, `/api/search?q=...`
- POST `/api/register` (`name,email,password,role` buyer/supplier), `/api/login` (`email,password`), `/api/logout`
- GET `/api/workspace`; POST `/api/saved` (`record_id` toggles), `/api/alerts` (`category`); DELETE `/api/alerts/{id}`
- POST `/api/enquiries` (`record_id` optional, `subject,message`), `/api/newsletter` (`email`)
- POST `/api/submissions` (module, title, category, location, organisation, summary, body, meta; always pending; supplier or editor scope enforced)
- GET `/api/admin`; POST `/api/admin/records`; PUT `/api/admin/records/{id}` (edit); PATCH `/api/admin/records/{id}` (`status,verified`), `/api/admin/users/{id}` (`role`), `/api/admin/enquiries/{id}` (`status`)

Only published records appear in public lists. Demo records cannot be marked verified. Admin permissions enforced by API, not only UI. Failures return HTTP errors and a detail field.
