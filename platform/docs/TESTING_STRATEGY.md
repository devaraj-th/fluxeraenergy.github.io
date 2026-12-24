# Acceptance and testing

1. Open homepage at desktop and mobile widths; verify every main link.
2. Search BESS, filter tenders by category/location, open detail, save and unsave.
3. Sign up buyer, save alert, compare two products, create enquiry; confirm workspace persists after reload.
4. Sign up supplier, submit product/company for approval; verify not published yet.
5. Log out; sign in test admin through `/admin/`, moderate listing; confirm publicly visible after publishing (demo label remains). Edit content; change user role; close an enquiry; inspect audit and newsletter list.
6. Download research text and check original-source rules.
7. Check denial for unauthenticated and unauthorized access; cross-origin rejection, input validation, parameterized search.

Automated suite `tests/test_api.py` executes these API workflows with temporary SQLite. `tests/test_worker.mjs` executes matching hosted-preview workflows with an in-memory D1-compatible SQL adapter. PostgreSQL/Docker, external delivery, live ingestion, performance and pen test require a real staging server.
