# Diff Docs TBH

Next.js 16 app for comparing PDF documents with browser-side OCR. It also supports an admin directory and action logs backed by MySQL. OCR assets are copied to `public/tesseract` during installation so PDF content can be processed locally in the browser.

## Setup

Use npm and keep `package-lock.json` committed.

```sh
cd my-app
npm ci
cp .env.example .env
npm run dev
```

Fill in the database settings and `AUTH_SESSION_SECRET` in `.env`. On Windows PowerShell, `Copy-Item .env.example .env` also works. `NEXT_PUBLIC_BASE_PATH` is optional; set it to a leading-slash path such as `/compile-docs` when hosting under a subpath. The app also reads a legacy PHP session from `PHP_SESSION_SAVE_PATH` when present.

`DEV_AUTH_BYPASS` works only in development. Logout clears both the app and PHP session cookies. If the PHP cookie uses a custom path or domain, set `PHP_SESSION_COOKIE_PATH` and `PHP_SESSION_COOKIE_DOMAIN` to match it so the browser removes the correct cookie.
Use the same `NEXT_PUBLIC_BASE_PATH` value for `npm run build` and `npm run start`.

### Database

Run `npm run migrate` after `npm ci` on every deploy. It checks the database in `.env` against what this version needs and creates only what is missing: tables and columns from `scripts/migrations/002`–`007`. It never drops or rewrites data, so running it again is safe. `npm run migrate:check` reports the same list without changing anything, and exits with code 1 when something is missing.

`tb_admin` and `tb_employee_list` are shared with the other TBH systems. The check reports them but never creates them. `tb_action_log` (`007_action_log.sql`) belongs to this database: the admins page and the customers page write to it in the same transaction as their change, so saving fails until it exists.

### Password hash migration

`db_tbh_user.passwordInv` must allow at least 171 characters. The current TBH database was checked and already uses `VARCHAR(255)`. If another installation has a shorter column, run `scripts/migrations/001_password_hash.sql` before deploying this version. Existing SHA-1 hashes continue to verify and are replaced with salted scrypt hashes after each successful login. Accounts that never log in keep their old hash until their password is reset or that account is retired.

### Login rate limiting

Run `npm run migrate:login-rate-limit` before starting this version, or apply `scripts/migrations/002_login_rate_limit.sql` manually. Login attempts are counted in MySQL across app processes and server restarts: 5 per account, 30 per client address when `X-Forwarded-For` is present, and 1,000 total per 15 minutes. The ingress proxy must replace incoming `X-Forwarded-For` values so clients cannot choose their own address. The global limit still applies when no trusted address is available. The login route fails closed if the table is unavailable. The app removes old counters periodically as login requests arrive.

### Customer check lists

Run `npm run migrate:customer-check-profile` before starting this version. It creates `tb_customer_check_profile` if missing (`003_customer_check_profile.sql`) and adds the `forbidden_phrases` and `check_methods` columns (`004_customer_forbidden_phrases.sql`, `005_customer_check_methods.sql`), and creates the history table `tb_customer_check_profile_log` (`006_customer_check_profile_log.sql`). The customers page and the compare page fail to load profiles until the columns exist, and saving or deleting a customer fails until the history table exists (the change and its history entry are written in one transaction).

The history records who created, edited or deleted each customer list, when, and what changed (one line per change). Entries are kept after a customer is deleted; the customers page shows them per customer ("ประวัติการแก้ไข") and for everyone ("ประวัติทั้งหมด"). History starts when the table is created; earlier changes appear only in `tb_action_log`.

## Structure

| Path | Responsibility |
| --- | --- |
| `src/app` | Pages, layouts, and HTTP route handlers |
| `src/components` | Reusable UI and compare-page components |
| `src/core/models` | Shared application and API types |
| `src/core/services/client` | Browser API clients and URL handling |
| `src/core/services/compare` | Browser PDF OCR, comparison, and report generation |
| `src/core/services/server` | Server-side use cases |
| `src/core/repositories` | MySQL queries and row mapping |
| `src/lib/server` | Session, authorization, environment, and database infrastructure |
| `src/config`, `src/styles` | Navigation configuration and global styles |

API routes check access before calling server services. Admin roles are read from MySQL for each authorization check so changes apply across app instances. `ADMIN_USER_IDS` provides an optional environment-based admin fallback.

## SI to BL comparison

The Compare page treats the SI as the source of required shipping details and checks them across all BL pages, independent of page order or formatting. It reports matched, conflicting, missing, and manual-review items with the SI and BL page numbers. The two PDFs use canvas previews with independent page arrows and a zoom toolbar (50–300%, plus fit width) above each document. Conflicting BL values are highlighted in red, missing SI values in amber, and manual-review areas on both PDFs in blue. Results can be downloaded as Markdown. The comparison covers recognized fields in this SI format, including shipment details, goods, weights, dates, and contacts. SI-only administrative references are marked for manual review.

The BL is also checked against itself, with no SI needed: every place it names the vessel must name the same one (a different name on the same voyage is a conflict; on a different voyage it may be a feeder, so it needs review), every container number must carry a valid ISO 6346 check digit, and the container lines must add up to the BL's total packages, gross weight and CBM. On a scanned BL these differences are marked for review, since OCR may have misread a digit.

A customer check list (Customers page) chooses which checks run, wording the BL must contain, and wording it must not contain. A forbidden rule applies to the whole BL, or to one box when prefixed with the field id, e.g. `shipper: TEL`.

In the BL viewer, Add Text places an editable text overlay on the selected page. Click a placed note to edit it, or drag it to move it. Download saves a new BL PDF with the added text; the uploaded PDF and its original text are not changed.

Matched text is highlighted in green at its located positions on both SI and BL. A match without reliable page coordinates stays in the results list with an explanation and no green highlight.

Hovering or focusing a PDF highlight emphasizes that check and shows its field name. If the same check has a located highlight in the other document, that viewer opens the relevant page and scrolls to it.

The SI/BL feature keeps page and viewer types in `src/core/models/compare`, comparison, validation, highlight projection, summaries, and report formatting in `src/core/services/compare`, and rendering and user interactions in `src/components/compare`. The route in `src/app/compare` coordinates these parts.

PDF text is read locally in the browser. Pages without usable embedded text fall back to English OCR. Because the field rules are format-specific and OCR can make mistakes, flagged items must be checked against the PDFs.

## Checks

```sh
npm run typecheck
npm run lint
npm run test
npm run build
```
