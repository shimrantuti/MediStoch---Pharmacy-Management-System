## PHARMACY-MANAGEMENT-SYSTEM

![Python](https://img.shields.io/badge/python-3.13-blue?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/django-6.0-green?logo=django&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/postgresql-16-blue?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/react-vite-61dafb?logo=react&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-yellow)

A full-stack pharmacy inventory and billing system. **Django REST Framework + JWT** backend, **React (Vite, Tailwind)** frontend, **PostgreSQL** database.

Its core problem is selling stock safely: every sale must come from batches that are not expired, the earliest-expiring stock must go first, and stock levels must stay correct when orders are edited or cancelled.

### Database Schema Design

![ER Diagram](https://github.com/user-attachments/assets/68c89bd8-0149-44c8-a54e-d4c627939ac1)

👉 [View interactive Database Schema Design here](https://dbdiagram.io/d/69c2eeeefb2db18e3bf62206)

---

## Key Features

- **Batch-level inventory** with expiry dates, MRP and purchase price per batch.
- **FEFO sales (First-Expire-First-Out):** selling a quantity automatically allocates it across batches, earliest expiry first, starting from the batch the seller picked.
- **Safe stock handling:** stock is deducted and restored inside database transactions; a `CHECK` constraint makes negative stock impossible at the database level.
- **Order lifecycle:** `DRAFT -> COMPLETED` or `DRAFT -> CANCELLED`. Cancelling restores stock; completed and cancelled orders are frozen.
- **Price snapshot:** each sale item stores `price_at_sale`, so later MRP changes never alter old bills. The server sets it; clients cannot.
- **Expiry management:** expiring-soon (30 days), expired and out-of-stock reports; admins can remove expired batches from sellable inventory (`DISPOSED`).
- **Role-based access (JWT):** `ADMIN` has full access, `SELLER` can sell and read stock. Roles are enforced on the server and mirrored in the JWT so the UI can adapt.
- **Stock-in from the UI:** create a purchase order with a supplier, then **Receive Stock** records the supplier invoice and creates the stock batch in one transaction.
- **Django admin** for back-office work.

## Design decisions worth knowing

| Topic | Decision |
|---|---|
| Concurrency | Rows are locked with `select_for_update()` in one fixed order (Order -> Batches by id) so concurrent sales can't oversell or deadlock. Stock is changed with `F()` expressions, not read-modify-write. |
| Server is the source of truth | `total_amount`, `price_at_sale` and order status transitions can't be set through the API; they are computed or validated server-side. |
| Business rules live on the model | `SalesOrderItem.save()/delete()` enforce draft-only edits, expiry and stock checks, so the REST API and the Django admin follow the same rules. |
| Dates | Expiry uses the pharmacy's local date (`TIME_ZONE=Asia/Kolkata`, `timezone.localdate()`), not UTC. |
| Safe deletes | Records that would cascade-delete stock history (suppliers with purchases, invoices with batches...) return `409 Conflict`. Orders are cancelled, never deleted. |
| Config | All environment-specific values come from environment variables; `DATABASE_URL` selects PostgreSQL, otherwise SQLite is used for quick local runs. |

## Tech Stack

- **Backend:** Python 3.13, Django 6, Django REST Framework, SimpleJWT, django-cors-headers
- **Database:** PostgreSQL (SQLite fallback for local development)
- **Frontend:** React, Vite, Tailwind CSS, Axios
- **Deployment:** Gunicorn, WhiteNoise, Render blueprint (`render.yaml`)

---

## Local setup

### 1. Backend

```bash
git clone https://github.com/shimrantuti/Pharmacy-Management-System.git
cd Pharmacy-Management-System

python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env               # Windows: copy .env.example .env
```

**Option A, SQLite (quickest):** leave `DATABASE_URL` commented out in `.env`.

**Option B, PostgreSQL (matches production):**

```bash
docker compose up -d db
# then uncomment DATABASE_URL in .env:
# DATABASE_URL=postgresql://pharmacy:pharmacy@localhost:5432/pharmacy
```

```bash
python manage.py migrate           # also creates the ADMIN and SELLER roles
python manage.py createsuperuser
python manage.py runserver
```

Create staff users in `http://127.0.0.1:8000/admin/` and add them to the **ADMIN** or **SELLER** group. (Superusers are treated as admins.)

### 2. Frontend

```bash
cd frontend
npm install
npm run dev                        # http://localhost:5173
```

### 3. Tests

```bash
python manage.py test
```

The suite covers FEFO allocation, stock restore on cancel/edit/delete, expired and disposed batches, the order lifecycle, price/total tampering, role permissions, JWT role claims, and delete safety.

---

## API overview

All endpoints need `Authorization: Bearer <access token>`.

| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/token/`, `POST /api/token/refresh/` | public | Login (token includes `role`) and refresh |
| `/inventory/category/`, `/inventory/medicine/` | Admin write, Seller read | Master data (`?search=` on medicines) |
| `/inventory/batch/?medicine=<id>` | Admin write, Seller read | Sellable batches in FEFO order |
| `GET /inventory/batch/expiring_soon/`, `expired/`, `out_of_stock/` | Admin, Seller | Stock reports |
| `POST /inventory/batch/<id>/dispose/` | Admin | Remove an expired batch from inventory |
| `POST /inventory/order/` | Admin, Seller | Start a `DRAFT` order |
| `POST /inventory/order/<id>/add_medicine/` | Admin, Seller | FEFO allocation of `{medicine, starting_batch, quantity}` |
| `PATCH /inventory/order/<id>/` `{"status": "COMPLETED"}` | Admin, Seller | Complete the sale |
| `POST /inventory/order/<id>/cancel_order/` | Admin, Seller | Cancel and restore stock |
| `/inventory/SalesOrderItem/` | Admin, Seller | Edit or remove items of a draft order |
| `/inventory/supplier/`, `purchaseOrder/`, `purchaseInvoice/` | Admin | Purchasing |
| `POST /inventory/purchaseOrder/<id>/receive/` | Admin | Receive stock: creates the invoice and batch, completes the order |

---

## Deployment

### Backend + PostgreSQL on Render

1. Push the repo to GitHub, then in Render choose **New -> Blueprint** and select the repo. `render.yaml` provisions the web service and a PostgreSQL database and wires `DATABASE_URL` for you.
2. Fill in the variables Render asks for:
   - `CORS_ALLOWED_ORIGINS`: your frontend URL, e.g. `https://pharmacy.netlify.app`
   - `CSRF_TRUSTED_ORIGINS`: the API's own URL, e.g. `https://pharmacy-api.onrender.com`
   - `DJANGO_SUPERUSER_USERNAME`, `DJANGO_SUPERUSER_EMAIL`, `DJANGO_SUPERUSER_PASSWORD`
3. `build.sh` installs dependencies, collects static files, runs migrations and creates the first admin.

### Frontend (Netlify / Vercel / Cloudflare Pages)

- Build command `npm run build`, publish directory `dist`, base directory `frontend`.
- Set `VITE_API_URL` to your deployed API URL (no trailing slash).
- `frontend/public/_redirects` makes React Router deep links work on Netlify.

### Environment variables

| Variable | Purpose |
|---|---|
| `DJANGO_SECRET_KEY` | Required when `DJANGO_DEBUG` is off |
| `DJANGO_DEBUG` | `True` for local development only |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@HOST:PORT/DBNAME` (add `?sslmode=require` if your host needs it) |
| `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS` | Comma-separated lists |
| `DJANGO_TIME_ZONE` | Defaults to `Asia/Kolkata` |

---

## Screenshots

### Admin Login
![Admin Login](https://github.com/user-attachments/assets/f0fb515a-d2af-4374-8705-5b9c3b338fec)

### Pharmacy Dashboard
![Pharmacy Dashboard](https://github.com/user-attachments/assets/e80ea1f0-8449-44c9-885e-36992a897018)

### Inventory & Batch Management
![Inventory Management](https://github.com/user-attachments/assets/9f87e9e2-df11-44ef-98d9-0a05de6042d4)

### Add Medicine
![Add Medicine](https://github.com/user-attachments/assets/49d3db65-1958-4024-8e20-bd145cf6fdc2)

### Medicine List & Low Stock Alert
![Medicine List](https://github.com/user-attachments/assets/e6500908-79d9-41d4-b33f-70a76f8dde52)

### Purchase Detail Entry
![Purchase Detail](https://github.com/user-attachments/assets/1bfcf224-844c-49a3-b6cf-8a0a63eaa6f7)

---

## Known limitations / future work

- `PurchaseOrder.medicine_name` is a plain text field and each purchase order holds a single medicine; a proper `PurchaseOrderItem` table linked to `Medicine` would be the next schema improvement.
- Add a concurrency test that fires simultaneous sales at one batch (it is only meaningful on PostgreSQL).
- Returns/refunds, GST invoices and PDF bills.

## License

MIT
