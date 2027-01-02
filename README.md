# Khmer OCR Document Management

A document-management project for organizing Khmer-language files and extracting text from PDF and image scans.

## Project status

- **Frontend:** React dashboard for signing in, searching across filenames, extracted OCR text, and notes, filtering by type, OCR status, notes, or verified forms, sorting by date, name, file size, or OCR status, viewing live storage/OCR/verified-form summary counts, uploading PDF/image files, and exporting documents or verified forms as CSV.
- **Backend:** Laravel API for authenticated document uploads, OCR-text search, status/verified-form filtering, summary stats, and UTF-8 CSV exports. Files are stored on Laravel's private local disk.
- **OCR:** Background Khmer/English recognition, document analysis, table and schedule reading, page progress, retries, and UTF-8 text/CSV downloads. Processing runs locally with Tesseract and PyMuPDF.

## Requirements

- PHP 8.3 or later and Composer
- Node.js and npm
- Python 3.10 or later and Tesseract 5 with Khmer (`khm`) and English (`eng`) language data for OCR

## Run locally

### Backend API

In PowerShell:

```powershell
cd backend
composer install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
if (-not (Test-Path database\database.sqlite)) { New-Item -ItemType File database\database.sqlite }
php artisan key:generate
php artisan migrate
php artisan serve
```

The API is available at `http://127.0.0.1:8000`. Configure a database in `backend/.env` if you do not want to use SQLite.

### Frontend

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. The frontend connects to the API at `http://127.0.0.1:8000/api` by default. Set `VITE_API_BASE_URL` in `frontend/.env.local` to override it. The backend's `FRONTEND_URL` must match the browser origin (default `http://localhost:5173`) for CORS.

### OCR runtime and worker

From the repository root, create the Python environment and install the OCR dependencies:

```powershell
python -m venv ocr-service/venv
./ocr-service/venv/Scripts/python.exe -m pip install -r ocr-service/requirements-ocr.txt
winget install --id UB-Mannheim.TesseractOCR --exact
```

Install both `khm.traineddata` and `eng.traineddata` from the [official Tesseract language models](https://github.com/tesseract-ocr/tessdata_fast) into the engine's `tessdata` directory, or place them in `ocr-service/.runtime/tessdata`. Run `tesseract --list-langs` (with `--tessdata-dir` when using a separate directory) to verify them. On Linux, install `tesseract-ocr`, `tesseract-ocr-khm`, and `tesseract-ocr-eng` with your package manager and use `ocr-service/venv/bin/python` for Python commands.

The backend detects the project's Python environment and the default Windows Tesseract installation. Set `OCR_PYTHON_BINARY`, `OCR_TESSERACT_BINARY`, or `OCR_TESSDATA_PATH` in `backend/.env` to override those paths.

In a third terminal:

```powershell
cd backend
php artisan queue:work ocr --queue=ocr --tries=1 --timeout=330
```

Enable PHP's `pdo_sqlite` extension in `php.ini` when using SQLite. If it is installed but disabled, the worker and migration commands can also use `php -d extension=pdo_sqlite`. Run PHPUnit directly with this flag when needed because `artisan test` and `artisan serve` start another PHP process that does not inherit it.

Upload a PDF, PNG, or JPEG, select **Analyze / read**, choose Khmer, English, or both, and start recognition. Choose **Plain text** when table structure is not needed. Progress and results remain available after closing the dialog. **Read document** opens completed results for copying or downloading. Files remain private to their owner. OCR supports up to 25 pages and 10 MB per document, with a five-minute processing limit; password-protected PDFs require an unlocked copy. Restart the worker after changing backend OCR code or configuration.

Select **Analyze / read**, choose **Tables & schedules**, and select **Analyze document** to preserve table rows and columns. The analysis view retains headers, wrapped text, merged cells, and blank cells. **Schedule reader** links each recognized time to its own row's activity, location, and other source columns, with nearby source headings retained for date context. PDF text is used directly when available; scans use positioned OCR words and grid detection. Borderless schedules are inferred conservatively and marked for review. Missing values and dates are not invented. Cells with low OCR scores, inferred boundaries, or no recognized scan text are highlighted for checking against the original.

Tables can be copied to a spreadsheet or downloaded as UTF-8 CSV. Source merged cells are repeated across their covered rows/columns in the spreadsheet export. **Reading text** and **Read aloud** follow document order and read table rows with their column headings. Read aloud requires an installed local Khmer or English browser voice. Existing plain-text results must be analyzed again in Tables & schedules mode to obtain structured tables. API requests that omit `mode` retain plain-text behavior.

### Administrative form review

Choose **Administrative form** to read a single request form. The OCR service looks for Khmer or English labels for **full name**, **gender**, **date of birth**, **national ID**, **phone**, and **address** and returns each value with its page, position, and OCR score. Dates of birth (numeric, Khmer digits such as `១៤/០៨/២០០៣`, Khmer month names such as `១៤ សីហា ២០០៣`, and English month names such as `14 Aug 2003`) are normalized to `YYYY-MM-DD`; gender variants (`Male`/`M`/`ប`, `Female`/`F`/`ស`) are normalized to `ប្រុស`/`ស្រី`; and Khmer or fullwidth digits and dashes in national ID and phone fields are normalized to ASCII, while keeping the original text in `recognized_value`. If a label is missing or appears more than once, the field is left blank rather than guessed. The review screen shows the original page beside the fields, highlights where each value was found, and lets you correct and confirm every field, including blank ones. When all six fields are confirmed and saved, **Download verified JSON** exports a snapshot with the verification time, and **Export verified forms** (`GET /api/documents/forms/export`) downloads all verified forms as a single UTF-8 BOM CSV spreadsheet. Corrections are tied to the current result: if the document is analyzed again or changed elsewhere, saving returns a conflict and asks you to load the latest result. While a document is being analyzed again, the last successful result remains visible.

To compare form preprocessing options (raw, deskew, denoise/threshold, combined), install `ocr-service/requirements-benchmark.txt` and run `python benchmark_forms.py --manifest path/to/manifest.json` from `ocr-service`, or `--demo` to generate a synthetic Khmer sample (uses `--font`, default `C:/Windows/Fonts/KhmerOS.ttf`). The manifest lists images with their expected `text` and `fields`; the script prints aggregate accuracy metrics as JSON.

## Run with Docker

```powershell
docker compose up --build
```

Open `http://127.0.0.1:8080`. The stack builds the frontend into an nginx image and runs the Laravel API (PHP-FPM) and the OCR queue worker from one image that includes Tesseract with Khmer and English data. A one-time `init` service generates the application key and runs migrations before the API and worker start. The SQLite database, application key, and uploaded documents are kept in the `state` and `documents` volumes. Health checks monitor `api`, `worker`, and `web`, and the web port is bound to localhost only.

### Deploy to a Linux VPS with HTTPS

1. Install Docker, Docker Compose, Caddy, and Git on an Ubuntu server (2 GB RAM minimum recommended for Tesseract OCR):

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 caddy git
sudo systemctl enable --now docker caddy
```

2. Clone the repository and start the services in the background:

```bash
git clone https://github.com/phearunpo/Khmer-OCR-Document-Management-.git khmerdocs
cd khmerdocs
docker compose up -d --build
```

3. Point your domain's DNS A record to the server IP, copy `infrastructure/Caddyfile.example` to `/etc/caddy/Caddyfile`, replace `ocr.example.com` with your domain, and reload Caddy (`sudo systemctl reload caddy`). Caddy automatically provisions HTTPS and proxies to `127.0.0.1:8080`.

4. To deploy updates later: `git pull && docker compose up -d --build`.

5. To back up the SQLite database, `app.key`, and uploaded documents while the stack is running, run `./infrastructure/backup.sh` (writes to `./backups/<timestamp>/`, which is git-ignored). Keep backups private.

## Authentication and document API

Create an account to receive a Laravel Sanctum bearer token:

```powershell
curl.exe -H "Content-Type: application/json" -d '{"name":"Your Name","email":"you@example.com","password":"your-password","password_confirmation":"your-password"}' http://127.0.0.1:8000/api/register
```

Register in the frontend or sign in with an existing user account. For direct API requests, use the returned `token` as `Authorization: Bearer YOUR_TOKEN`. Registration and login are rate limited.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/register` | Create an account and receive a bearer token |
| `POST` | `/api/login` | Exchange email and password for a bearer token |
| `POST` | `/api/logout` | Revoke the current bearer token (authentication required) |
| `POST` | `/api/logout/others` | Revoke the authenticated user's other bearer tokens |
| `GET` | `/api/documents/summary` | Return the authenticated user's document totals by type plus `total_size_bytes`, `ocr_not_started`, `ocr_completed`, `ocr_processing`, `ocr_failed`, `verified_forms`, `favorites`, and `archived` counts |
| `PUT` | `/api/user` | Update the authenticated user's name and email |
| `PUT` | `/api/user/password` | Change the authenticated user's password (rate limited; revokes other active sessions) |
| `GET` | `/api/documents` | List 10 documents per page by default; accepts `page`, `per_page` (1-100), `search` (matches filename, extracted OCR text, and notes), `type=PDF\|Image`, `ocr_status=not_started\|queued\|processing\|completed\|failed`, `verified_forms=1`, `has_notes=1`, `min_size`, `max_size` (bytes), `favorites=1`, `archived=1` (archived documents are excluded by default), `sort=name\|date\|size\|ocr_status`, and `direction=asc\|desc` (authentication required) |
| `GET` | `/api/documents/export` | Download all matching documents as CSV (including `ocr_status` and `has_verified_form`) using the library's search, type, OCR status, verified-form, favorite, archive, and sort filters |
| `GET` | `/api/documents/forms/export` | Download all of the authenticated user's verified administrative forms as a single UTF-8 BOM CSV spreadsheet |
| `GET` | `/api/documents/{id}` | Return metadata for one document owned by the authenticated user |
| `POST` | `/api/documents/{id}/ocr` | Queue recognition with `language=khm+eng`, `khm`, or `eng`, and optional `mode=text`, `structured`, or `form`; returns 202, or 409 when already queued/processing |
| `GET` | `/api/documents/{id}/ocr` | Read recognition status, page progress, errors, the last successful text/analysis, `result_language`, `form_revision`, and `verified_at` |
| `PUT` | `/api/documents/{id}/ocr/form` | Save form corrections with the current `revision` and `fields` (`full_name_kh`, `sex`, `dob`, `id_number`, `phone`, `address`, each with `value` and `confirmed`); returns 409 if the result has changed |
| `GET` | `/api/documents/{id}/ocr/form/download` | Download the verified form as JSON once all fields are confirmed and saved |
| `GET` | `/api/documents/{id}/ocr/download` | Download completed text as a private UTF-8 `.txt` file |
| `GET` | `/api/documents/{id}/ocr/tables/{table}/download` | Download an owned completed table, such as `p1-t1`, as UTF-8 CSV |
| `GET` | `/api/documents/{id}/notes` | Read notes for an owned document |
| `PATCH` | `/api/documents/{id}/notes` | Replace or clear notes for an owned document (up to 10,000 characters) |
| `PATCH` | `/api/documents/{id}/favorite` | Mark or unmark a document as a favorite |
| `PATCH` | `/api/documents/{id}/archive` | Archive or restore a document |
| `POST` | `/api/documents` | Upload one document using multipart form field `file` (authentication required) |
| `PATCH` | `/api/documents/{id}` | Rename an owned document while preserving its PDF, PNG, or JPEG extension |
| `GET` | `/api/documents/{id}/preview` | Preview a private document owned by the authenticated user |
| `GET` | `/api/documents/{id}/download` | Download a private document owned by the authenticated user |
| `DELETE` | `/api/documents/{id}` | Delete one of the authenticated user's documents and its stored file (authentication required) |
| `DELETE` | `/api/documents/bulk` | Delete 1-100 owned documents by sending unique document IDs in the `ids` array |

Uploads accept PDF, PNG, and JPEG files up to 10 MB. Files are stored privately and are not exposed by a public URL. Private downloads and previews include `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff` headers. The API response includes document metadata, not the private storage path.

Example upload, using the bearer token returned by login:

```powershell
curl.exe -H "Authorization: Bearer YOUR_TOKEN" -F "file=@document.pdf" http://127.0.0.1:8000/api/documents
```

## Tests

From `backend`:

```powershell
php artisan test
```

The PHP CLI must have the PDO SQLite extension enabled to run tests with the in-memory SQLite database.

Run the OCR unit checks from `ocr-service` with `./venv/Scripts/python.exe -m unittest discover -s tests -v`. The backend's real-engine PDF/image integration checks are enabled by setting `$env:RUN_OCR_INTEGRATION = '1'` before running PHPUnit; these require the OCR runtime above. The remaining backend tests fake the external engine and do not require Tesseract.
