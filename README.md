## MEDISTOCK - PHARMACY-MANAGEMENT-SYSTEM

![Python](https://img.shields.io/badge/python-3.13-blue?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/django-6.0-green?logo=django&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/postgresql-supported-336791?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/react-vite-61dafb?logo=react&logoColor=white)
![Tests](https://img.shields.io/badge/tests-51%20passing-brightgreen)
![License](https://img.shields.io/badge/license-MIT-yellow)
![GitHub stars](https://img.shields.io/github/stars/shimrantuti/MediStoch---Pharmacy-Management-System?style=social)

A full-stack Pharmacy Management System built with **Django REST Framework, JWT authentication, React and PostgreSQL** to simulate real-world pharmacy inventory, batch management, sales, purchasing and order workflows.

The system is designed around accurate stock tracking, batch-level inventory control, expiry management, role-based access, and transaction-safe operations.

> 🔗 **Live demo:** _coming soon (deployment in progress)_

---

## 📌 Overview

Managing medicines is more complex than simply storing a medicine name and quantity.

A real pharmacy may have:

- Multiple batches of the same medicine
- Different expiry dates
- Different quantities across batches
- Changing stock after every sale
- Customer orders with different statuses
- Expired inventory that should not be sold
- Different permissions for administrators and sellers

This project models these workflows through a RESTful Django backend with business rules enforced on the server, and a React frontend for day-to-day use.

---

## 🗃️ Database Design

The system uses a relational database design centered around medicines, batches, suppliers, purchases, and orders.

**Main entities**

```
Category
   └── Medicine
          └── Batch
                 └── SalesOrderItem
                          └── Order

Supplier
   └── PurchaseOrder
          └── PurchaseInvoice
                 └── Batch   (stock received against an invoice)
```

The database design focuses on:

- Relationships between entities (foreign keys)
- Batch-level inventory tracking
- Historical transaction data
- Referential integrity

### Database Schema Design

![ER Diagram](https://github.com/user-attachments/assets/68c89bd8-0149-44c8-a54e-d4c627939ac1)

👉 [View interactive Database Schema Design here](https://dbdiagram.io/d/69c2eeeefb2db18e3bf62206)

---

## ✨ Key Features

### 🔐 Authentication & Authorization

- JWT authentication using Django REST Framework Simple JWT (access + refresh tokens)
- The token carries the user's **role**, so the React UI can show the right menu
- Every endpoint is protected; the default permission is "must be logged in"
- Role-based access using Django Groups: **ADMIN** and **SELLER** (created automatically by a migration)
- Roles are checked on the server for every request, so removing a role or deactivating a user takes effect immediately, even for tokens already issued
- Sellers can sell and read stock but cannot use admin-only operations (suppliers, purchasing, expired-batch disposal)

### 💊 Medicine Management

- Create and manage medicines and categories
- Store generic name and description
- Configure medicine-specific low-stock thresholds
- Track total usable stock across batches

### 📦 Batch-Level Inventory

- Multiple batches can belong to the same medicine
- Track batch number, manufacturing date, expiry date, purchase price, MRP, current quantity and inventory status
- Maintain batch-level stock accuracy
- Prevent expired or disposed batches from being used for sales

### 📊 Smart Stock Management

The system dynamically identifies:

- 🟢 Available stock
- ⚠️ Low-stock medicines
- ❌ Out-of-stock medicines
- ⏳ Batches expiring soon (within 30 days)
- 🔴 Expired batches

Expired and disposed stock is not counted as usable inventory.

### 🧾 Sales & Order Management

Orders follow a controlled lifecycle:

```
DRAFT
  ├── COMPLETED
  └── CANCELLED
```

The system supports:

- Customer name and phone number
- Multiple medicines in an order
- Multiple batches for the same medicine
- Automatic stock deduction
- Automatic bill calculation (always computed by the server)
- Sale-time price storage
- Order cancellation with stock restoration
- Protection against modifying completed or cancelled orders
- Protection against changing customer information after order creation

### 🔄 Multi-Batch Stock Allocation (FEFO)

When a requested quantity cannot be fulfilled from one batch, the system allocates stock across multiple valid batches, **First-Expire-First-Out**.

Example:

```
Requested: 25 units

Batch A (expires first)  → 10 units  @ MRP 10
Batch B                  → 15 units  @ MRP 12
-------------------------------------------
Bill                     → 10×10 + 15×12 = 280
```

Only active, non-expired batches with available stock are considered.

### 📥 Stock-In From the UI (Purchasing)

- Create a purchase order with a supplier and a medicine
- **Receive Stock** records the supplier invoice and creates the stock batch **in one database transaction**, then marks the purchase order as completed
- Rejects duplicate invoice or batch numbers, already-expired stock, future manufacture dates and zero quantities
- The received batch is immediately available for sale

### 🗑️ Expired Inventory Disposal

Expired stock can remain in the database for historical purposes while being removed from active inventory.

- Inventory follows: `ACTIVE → DISPOSED`
- Expired batches with remaining stock appear in the expired-batch dashboard
- Only ADMIN users can dispose of expired inventory
- Disposal does not delete the database record, so history is preserved

### 🖥️ React Frontend

| Page | What it does |
|---|---|
| Login | JWT login with role-aware navigation |
| Dashboard | Out-of-stock, expiring-soon and expired lists with medicine names |
| Categories / Medicines | Create and manage master data |
| Batches | Browse stock and expiry per batch |
| New Sale | Customer details, FEFO stock allocation, running bill, complete or cancel |
| Orders | Sales history with status and total |
| Suppliers (admin) | Manage suppliers |
| Purchases (admin) | New purchase order and Receive Stock |

### 📄 API Pagination

Large API responses use DRF pagination (page size 10), with explicit ordering on every list so pages stay consistent on PostgreSQL.

---

## 🧠 Important Business Rules

The backend enforces these rules itself instead of relying on the frontend.

- **Stock cannot become negative.** Enforced in application code and by a database `CHECK` constraint.
- **Expired medicines cannot be sold.** Only active batches whose expiry date is in the future are sellable, from every endpoint.
- **Expired stock does not count as available stock.** A medicine is out of stock when it has no usable quantity in any non-expired, active batch.
- **The server is the source of truth.** `total_amount` and `price_at_sale` cannot be set by the client, and a new order must start as `DRAFT`.
- **Items can only change on DRAFT orders.** Completed and cancelled orders are frozen.
- **An empty order cannot be completed.**
- **Customer information is immutable** after order creation.
- **Sale price is preserved.** `price_at_sale` stores the price used in the transaction, so historical bills stay accurate even if the batch MRP changes later.
- **Safe deletes.** Records that would cascade-delete stock history (for example a supplier with purchases) return `409 Conflict`. Orders are cancelled, never deleted.
- **Local dates for expiry.** Expiry checks use the pharmacy's local date (Asia/Kolkata), not UTC.

---

## ⚙️ Transaction-Safe Inventory Operations

Inventory changes are handled carefully to prevent inconsistent stock. The project uses:

- `transaction.atomic()`
- `select_for_update()`
- Django `F()` expressions

for selling stock, updating or deleting order items, changing batches, multi-batch allocation, restoring stock on cancellation and receiving stock.

Rows are always locked in the same order (Order → Batches by id) so concurrent requests cannot deadlock. This helps ensure that related changes succeed or fail together and reduces the risk of incorrect stock during concurrent operations.

> Note: SQLite ignores `select_for_update()`, so the row locking only has real effect on **PostgreSQL**.

---

## 📊 API Overview

All endpoints need `Authorization: Bearer <access_token>` except login.

| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/token/`, `POST /api/token/refresh/` | public | Login (token includes `role`) and refresh |
| `/inventory/category/`, `/inventory/medicine/` | Admin write, Seller read | Master data (`?search=` on medicines) |
| `/inventory/batch/?medicine=<id>` | Admin write, Seller read | Sellable batches in FEFO order |
| `GET /inventory/batch/out_of_stock/` | Admin, Seller | Medicines with no usable stock |
| `GET /inventory/batch/expiring_soon/` | Admin, Seller | Batches expiring within 30 days |
| `GET /inventory/batch/expired/` | Admin, Seller | Expired batches with remaining stock |
| `POST /inventory/batch/{id}/dispose/` | Admin | Remove an expired batch from inventory |
| `POST /inventory/order/` | Admin, Seller | Start a `DRAFT` order |
| `POST /inventory/order/{id}/add_medicine/` | Admin, Seller | FEFO allocation of `{medicine, starting_batch, quantity}` |
| `PATCH /inventory/order/{id}/` with `{"status": "COMPLETED"}` | Admin, Seller | Complete the sale |
| `POST /inventory/order/{id}/cancel_order/` | Admin, Seller | Cancel and restore stock |
| `/inventory/SalesOrderItem/` | Admin, Seller | Edit or remove items of a draft order |
| `/inventory/supplier/`, `/inventory/purchaseOrder/`, `/inventory/purchaseInvoice/` | Admin | Purchasing |
| `POST /inventory/purchaseOrder/{id}/receive/` | Admin | Receive stock: creates the invoice and batch, completes the order |

---

## 🛠️ Tech Stack

| Category | Technology |
|---|---|
| Language | Python 3.13, JavaScript |
| Backend | Django 6.0, Django REST Framework 3.16 |
| Authentication | Simple JWT, django-cors-headers |
| Database | PostgreSQL (SQLite fallback for quick local runs) |
| Frontend | React, Vite, Tailwind CSS, Axios, lucide-react |
| Testing | Django / DRF test suite (51 tests), Postman |
| Deployment | Gunicorn, WhiteNoise, Render blueprint (`render.yaml`) |
| Admin Interface | Django Admin |
| Version Control | Git & GitHub |
| Development | VS Code |

---

## 📁 Project Structure

```
MediStoch---Pharmacy-Management-System/
│
├── core/
│   ├── settings.py        # environment-driven config (PostgreSQL via DATABASE_URL)
│   ├── urls.py
│   └── wsgi.py / asgi.py
│
├── inventory/
│   ├── models.py          # business rules live on the models
│   ├── serializer.py
│   ├── views.py
│   ├── permissions.py
│   ├── admin.py
│   ├── urls.py
│   ├── tests.py           # 51 automated tests
│   └── migrations/
│
├── frontend/
│   ├── src/
│   │   ├── components/Layout.jsx
│   │   ├── pages/         # Dashboard, Login, NewSale, Orders, Purchases, ...
│   │   └── services/api.js
│   ├── public/_redirects
│   └── .env.example
│
├── manage.py
├── requirements.txt
├── build.sh               # build step for the hosting platform
├── render.yaml            # Render blueprint (web service + PostgreSQL)
├── docker-compose.yml     # local PostgreSQL
├── .env.example
├── LICENSE
└── README.md
```

---

## 🚀 Installation & Setup

### 1. Clone the repository

```bash
git clone https://github.com/shimrantuti/MediStoch---Pharmacy-Management-System.git
cd MediStoch---Pharmacy-Management-System
```

### 2. Create and activate a virtual environment

```bash
python -m venv .venv
```

Windows

```bash
.venv\Scripts\activate
```

Linux / macOS

```bash
source .venv/bin/activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure the environment

```bash
copy .env.example .env        # Windows
cp .env.example .env          # Linux / macOS
```

**Option A, SQLite (quickest):** leave `DATABASE_URL` commented out in `.env`.

**Option B, PostgreSQL (matches production):** create a database, then set

```
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/DBNAME
```

With Docker you can start a ready database using `docker compose up -d db` and the URL shown in `.env.example`.

### 5. Apply migrations and create an administrator

```bash
python manage.py migrate
python manage.py createsuperuser
```

`migrate` also creates the **ADMIN** and **SELLER** groups.

### 6. Start the backend

```bash
python manage.py runserver
```

The API will be available at `http://127.0.0.1:8000/`.

### 7. Start the frontend

```bash
cd frontend
npm install
npm run dev
```

The app opens at `http://localhost:5173`.

---

🐳 Run with Docker

You can start the whole project (database, backend and frontend) with one command. You only need Docker Desktop.

bash
docker compose up --build

The first run takes a few minutes. When it is ready, open http://localhost:5173.

Part	What it is	Address
db	PostgreSQL 16	port 5433 on your computer
web	Django + Gunicorn (the backend API)	http://localhost:8000
frontend	React app served by nginx	http://localhost:5173

When the backend starts, it creates the tables, one admin and some demo data. The logins in docker-compose.yml (admin and demo_seller) are only for Docker on your own computer. Do not use them anywhere else.

Run the tests (they run on PostgreSQL inside Docker):

bash
docker compose exec web python manage.py test

Stop everything:

bash
docker compose down        # keeps your data
docker compose down -v     # also deletes the database data

Result: all 57 tests pass on PostgreSQL 16 inside Docker.

---

## 🔑 Admin Panel and Users

Open `http://127.0.0.1:8000/admin/` and sign in with the superuser.

To create a seller or another admin:

1. **Users → Add user**, set a username and password, and save.
2. Under **Groups**, choose **SELLER** or **ADMIN**.
3. Leave **Staff status** unticked for sellers so they can use the app but not the admin panel.

To remove someone's access, remove the group or untick **Active**. It takes effect immediately.

---

## 🧪 Testing

```bash
python manage.py test
```

The suite of **51 tests** covers:

- FEFO allocation across batches and stock deduction
- Stock restoration on cancel, edit and delete (and no double refund)
- Expired and disposed batches blocked on every sales path
- Order lifecycle and frozen completed or cancelled orders
- Client attempts to set price or total, or to create an already-completed order
- Role permissions, JWT role claims, and immediate effect of role changes
- Stock-in: purchase order, receive stock, rejection of bad deliveries
- Delete safety and batch validation

The REST API can also be tested manually with Postman:

```
Login → receive JWT access token → send token with protected requests
Authorization: Bearer <access_token>
```

---

## ☁️ Deployment

**Backend and PostgreSQL on Render**

1. Push the repository to GitHub, then in Render choose **New → Blueprint** and select the repo. `render.yaml` creates the web service and a PostgreSQL database and links them.
2. Fill in the variables Render asks for (see the table below).
3. `build.sh` installs dependencies, collects static files, runs migrations and creates the first admin.

**Frontend (Netlify, Vercel or Cloudflare Pages)**

- Base directory `frontend`, build command `npm run build`, publish directory `dist`.
- Set `VITE_API_URL` to the deployed API URL (no trailing slash).

**Environment variables**

| Variable | Purpose |
|---|---|
| `DJANGO_SECRET_KEY` | Required when `DJANGO_DEBUG` is off |
| `DJANGO_DEBUG` | `True` for local development only |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@HOST:PORT/DBNAME` |
| `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS` | Comma-separated lists |
| `DJANGO_SUPERUSER_USERNAME`, `DJANGO_SUPERUSER_EMAIL`, `DJANGO_SUPERUSER_PASSWORD` | First admin created by `build.sh` |
| `DJANGO_TIME_ZONE` | Defaults to `Asia/Kolkata` |

---

## 📷 Screenshots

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

## 🔍 Technical Challenges & Solutions

### 1. Preventing Incorrect Stock Updates

**Problem:** Simple stock updates can produce incorrect quantities when multiple database operations affect the same batch.

**Solution:** The project uses `transaction.atomic()`, `select_for_update()` and `F()` expressions, with a fixed lock order, to make stock-changing operations safer and transaction-aware.

### 2. Selling One Medicine From Multiple Batches

**Problem:** A requested quantity may exceed the stock available in the selected batch.

**Solution:** The backend checks subsequent valid batches and allocates the requested quantity across them in expiry order while keeping individual batch records.

### 3. Restoring Stock After Order Cancellation

**Problem:** Cancelling an order must return its sold quantities to the correct batches.

**Solution:** The system restores each order item's quantity to its batch inside a database transaction. Items of cancelled orders can no longer be deleted, which prevents restoring stock twice.

### 4. Preventing Expired Stock From Being Sold

**Problem:** A medicine can still have quantity remaining after its expiry date, and a second endpoint can bypass checks made in only one place.

**Solution:** Expiry and disposal rules live on the model, so every route (REST API and Django admin) goes through the same validation.

### 5. Preserving Historical Sale Prices

**Problem:** The current MRP of a batch may change after a sale.

**Solution:** The system stores `price_at_sale` on every `SalesOrderItem`, set by the server. This keeps historical billing independent of future price changes.

### 6. Preserving Expired Inventory History

**Problem:** Deleting expired batches would remove useful historical information.

**Solution:** Instead of deleting the record, the system changes `ACTIVE → DISPOSED`. The database keeps its history while the batch leaves active inventory.

### 7. Role-Based Inventory Operations

**Problem:** Every authenticated user should not be able to perform administrative inventory actions.

**Solution:** Custom DRF permission classes restrict operations based on authentication and Django Groups. For example:

```
SELLER
  ├── View permitted inventory
  ├── Create and manage sales
  └── Cannot dispose expired stock

ADMIN
  ├── Inventory management
  ├── Suppliers and purchasing
  └── Dispose expired stock
```

### 8. Not Trusting the Client

**Problem:** An API that accepts any field can be abused, for example by sending a custom `price_at_sale`, editing `total_amount`, or creating an order that is already `COMPLETED`.

**Solution:** Totals and prices are read-only and computed by the server, new orders must start as `DRAFT`, and automated tests try each of these attacks.

### 9. Atomic Stock-In

**Problem:** Receiving stock touches an invoice, a batch and the purchase order status. A failure halfway would leave the data inconsistent.

**Solution:** A single `receive` action creates all three inside one transaction and validates dates, quantities and unique invoice and batch numbers first.

### 10. Moving From SQLite to PostgreSQL

**Problem:** SQLite is fine for development but not for hosting: the file is lost on redeploy and it has no real row locking.

**Solution:** Configuration is read from environment variables, `DATABASE_URL` selects PostgreSQL, list endpoints have explicit ordering, and `render.yaml` provisions the database for deployment.

---

🛠️ Errors I Faced & How I Fixed Them

These are real problems I met while building, testing and deploying this project. I do not show any passwords. If I am not fully sure about the cause, I write "most likely".

Where	What went wrong	Why it happened	How I fixed it
My computer	No module named 'psycopg'	I ran the project with the wrong Python, not the project's .venv	I turned on .venv first. The prompt now shows (.venv)
My computer	UnorderedObjectListWarning	A list had no fixed order. A database can return rows in any order	I set an order on every list
Windows	LF will be replaced by CRLF	Windows and Linux end lines in different ways	I added a rule in .gitattributes and a clean-up step in the Dockerfile
Git	rejected ... (fetch first)	GitHub had README changes that my computer did not have	I pulled and merged first. I did not force push
Render	"Invalid username or password" on the live site	Most likely the online database was new and empty, so my local login was not there	The build script now makes or updates the admin on every deploy
Render	Slow first load, and Not Found: / in the logs	The free server sleeps when idle. Render also checks /, and my API has no page there	The login page tells the user to wait. The log line is harmless
Vercel	The import screen showed "Services"	Vercel found two apps in my repo	I imported only the frontend folder
Vercel	"Unable to connect to the server"	Most likely the server did not allow my website's address (this is called CORS). After I allowed it, the message changed to "Invalid username or password". That showed my requests were reaching the server	I allowed my website's address, and I also allowed *.vercel.app
Docker	failed to connect to the docker API	Docker Desktop was not running	I opened it and waited for "Engine running"
Tests	One test passed on my computer but failed in the container	The test expected DEMO_PASSWORD to be empty, but the container sets it	The test now clears it before it runs
Problems I stopped before they happened

I found these by reading my setup. They did not hurt me.

Script permission: Git saved build.sh as a file that cannot run. So render.yaml uses bash build.sh.
Paid plan by mistake: I wrote plan: free for the server and the database.
Wrong place for a setting: VITE_API_URL was set for Development only. I changed it to Production before I deployed.
404 after refresh: I added vercel.json so a page like /orders still opens after a refresh.
Port clash: The Docker database uses port 5433, so it does not clash with a PostgreSQL on my computer.

My own tests also found bugs, like the price and total being changed by the user, expired batches being sold, and stock being given back two times when an order was cancelled. You can read about them in Technical Challenges & Solutions above.

What I learned:

Always check which Python or environment is running.
One error message on the screen can have many causes. The browser's Network tab shows the real one.
Some settings are read only when the site is built, so I must deploy again after I change them.
A test should not depend on the computer it runs on.

---

## 📌 Current Development Status

### Completed

- Django backend and Django REST Framework APIs
- JWT authentication and role-based permissions
- Medicine, category, supplier and purchase management
- Batch-level inventory and stock-in (receive stock)
- Multi-batch (FEFO) sales allocation, automatic stock deduction, stock restoration on cancellation
- Order lifecycle management
- Expiry management APIs and admin-only batch disposal
- API pagination
- React frontend with role-aware navigation
- 51 automated tests
- PostgreSQL configuration and deployment setup

### In Progress

- Live deployment (Render + Netlify/Vercel)

### Planned

- Order detail view (which medicines were sold on each order)
- Printable GST invoice / PDF bill
- Returns and refunds
- Staff management screen inside the app
- Swagger / OpenAPI documentation
- Concurrency test that fires simultaneous sales at one batch (PostgreSQL)
- Full Docker packaging of the application

---

## ⚠️ Known Limitations

- `PurchaseOrder.medicine_name` is a plain text field and each purchase order holds a single medicine. A proper line-item table linked to `Medicine` would be the next schema improvement.
- Sellers cannot be created or have their passwords changed from inside the app; this is done in the Django admin.
- This is a learning and portfolio project. It has not been used by a real pharmacy and does not yet cover GST billing or other legal requirements.

---

## 🔮 Future Improvements

- Improved search and filtering
- Barcode / QR-based inventory operations
- Advanced analytics dashboard
- Demand forecasting
- Expiry and stock trend analysis

---

## 🎯 Project Highlights

This project focuses on engineering and real-world business logic, rather than only CRUD operations.

Key learning areas include:

- REST API design
- Database modeling
- Django ORM
- DRF serializers and viewsets
- JWT authentication
- Role-based authorization
- Transaction management and concurrency-aware stock updates
- Inventory business rules and batch-level stock management
- API pagination
- Automated testing
- React frontend integration
- PostgreSQL configuration and deployment
- Git and GitHub workflow

---

## 🙌 Author

B.Tech Computer Science & Engineering
BIT Mesra

GitHub: [https://github.com/shimrantuti](https://github.com/shimrantuti)

## ⭐ If you like this project

Give it a ⭐ on GitHub and share your feedback!

---
