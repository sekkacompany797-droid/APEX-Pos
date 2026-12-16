# APEX POS

APEX POS is a business management platform organized as an npm-workspaces
monorepo. The Web and Android clients use the same Express API and MongoDB
database. Public self-service registration creates a separate business workspace
and owner account.

## Public registration

APEX POS is publicly accessible. Open the Web app's sign-in page and select
**Create business account**. Enter the business name, country, city, owner name,
owner email, and a password of at least 12 characters.

Registration automatically creates a new business tenant and assigns the
registering user the Owner role. The owner is signed in automatically and
redirected to the dashboard. New users do not need an administrator to create
an account first.

## Architecture

```text
apps/
  api/       Express API, authentication, Mongoose models, and business logic
  mobile/    Expo Router Android application
  web/       React and Vite application
packages/
  shared/    TypeScript API contracts, validation, translations, and tokens
```

## Independent staging environment

`render.yaml` defines separate `apex-pos-staging` backend and
`apex-pos-staging-web` static web services. The Blueprint does not contain any
credentials or production database information.

In MongoDB Atlas:

1. Create a new cluster or a separate database/credential pair dedicated only
   to staging.
2. Create a database named `apex-pos-staging`.
3. Create a staging database user with access only to that database.
4. Allow only the Render staging service network range according to Atlas
   network policy. Do not use the production Atlas network allowlist as proof
   of isolation.

In Render:

1. Create or update the `apex-pos-staging` Blueprint.
2. Set `MONGODB_URI` only to the staging database URI.
3. Set `STAGING_DATABASE_NAME=apex-pos-staging`.
4. Set `STAGING_MONGODB_HOST` to the staging Atlas hostname.
5. Set a new staging-only `JWT_SECRET`.
6. Set `CORS_ORIGIN` to the exact staging web origin.
7. Set `BROWSER_USE_API_KEY` in the staging service secret environment only.
8. Set `VITE_API_URL` on the staging web service to the staging backend origin.

Create the staging administrator in the deployed environment using its secret
environment variables:

```powershell
npm run build --workspace @apex-pos/api
npm run setup:staging-admin
```

The setup command rejects mismatched database names or hostnames, including
`taskora` and `production`, and does not change any existing administrator.

After deployment, run read-only staging verification:

```powershell
npm run verify:staging
```

This requires `STAGING_API_URL`, `STAGING_ADMIN_EMAIL`, and
`STAGING_ADMIN_PASSWORD` in the command environment. It does not modify
business data or start a Browser Use run.

## Local setup

Requirements: Node.js 22+ and npm 10+.

```sh
npm install
```

Create local environment files from the examples. Windows PowerShell:

```powershell
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env
Copy-Item apps\mobile\.env.example apps\mobile\.env
```

Configure `apps/api/.env` before using the API:

- `MONGODB_URI`: the MongoDB Atlas Node.js driver URI for the `taskora` database.
- `JWT_SECRET`: a private random secret of at least 32 characters, stored only
  in the API environment or deployment secret manager.
- `CORS_ORIGIN`: comma-separated allowed Web/development origins.
- `TRUST_PROXY`: leave `0` unless the API runs behind a trusted reverse proxy;
  then set this to the actual proxy hop count.

The API starts its HTTP listener even when MongoDB is not configured, so its
health endpoint can report the missing prerequisite. Protected API operations
return `503` until the database is ready. Missing or invalid JWT configuration
also keeps readiness unavailable. Neither connection strings nor signing
secrets are written to logs or returned by health endpoints.

### MongoDB Atlas

1. In MongoDB Atlas, create a project and cluster. Atlas clusters use replica
   sets, which are required for atomic product and stock transactions.
2. Under **Database Access**, create a dedicated database user with only
   `readWrite` access to the `taskora` database. Do not reuse an Atlas account
   password.
3. Under **Network Access**, allow the developer machine's current public IP
   for local development. For deployment, allow only the API server's known
   egress IP/range; do not use `0.0.0.0/0` for production.
4. Choose **Connect → Drivers**, copy the Node.js connection URI, select
   `taskora` as the database, and set the URI as `MONGODB_URI` in
   `apps/api/.env`. This is the one MongoDB-specific environment variable
   required by the API. Keep the URI private and percent-encode special
   characters in the database user's username/password.
5. Set `JWT_SECRET` independently using a secret manager or a secure local
   secret-generation workflow. Do not place it in either client environment.
6. Start the API and check `http://localhost:4000/health`. Readiness is `ok`
   only when MongoDB and JWT configuration are ready; otherwise the endpoint
   returns `503` with non-sensitive status fields.

### First user

No manual administrator setup is required for normal public use. Open the Web
app, select **Create business account**, complete the registration form, and
sign in automatically.

The interactive `setup:admin` command remains available only for bootstrap or
controlled local deployments that need an initial system administrator. It is
not required for public customer registration.

Start the applications in separate terminals:

```sh
npm run dev:api
npm run dev:web
npm run dev:mobile
```

The Web client uses `VITE_API_URL`. Android uses `EXPO_PUBLIC_API_URL`; use the
development machine's LAN address for a physical device. These are public API
origins, not secrets. Both clients store only the short-lived access token
locally and use it to authenticate requests to the same API.

For the hosted API, set:

- `VITE_API_URL=https://apex-pos-api-k45y.onrender.com`
- `EXPO_PUBLIC_API_URL=https://apex-pos-api-k45y.onrender.com`

Both variables may also use the full API root
`https://apex-pos-api-k45y.onrender.com/api/v1`; the shared client normalizes
this value and does not append `/api/v1` twice.

## Authentication and permissions

- Passwords are hashed with bcrypt; password input is limited to bcrypt's
  supported 72-byte maximum and requires at least 12 characters for account
  creation.
- Login uses a 15-minute HS256 access token with issuer, audience, and expiry
  validation. User active status and current permissions are loaded from
  MongoDB on protected requests; password/role/permission changes invalidate
  existing tokens.
- Login attempts are limited to 10 per IP per 15 minutes. When running multiple
  API instances, configure a shared rate-limit store before deployment.
- `inventory:read` permits catalog/stock reads; `inventory:write` permits
  product/category edits and stock movements; `inventory:manage` permits
  product archive/restore and category deactivation.
- `users:read` lists users; `users:manage` creates, updates, or deactivates
  accounts. The API prevents self-deactivation and protects the bootstrap
  administrator.

Authentication endpoints:

- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `GET|POST /api/v1/users`
- `PATCH|DELETE /api/v1/users/:id` (DELETE deactivates the account)

All user-management endpoints require the corresponding user permission.
Inventory endpoints require a valid bearer token and the inventory permissions
listed above.

## Products & Inventory API

All routes are under `/api/v1` and require `Authorization: Bearer <access-token>`.
Product and category lists support `search`, `page`, and `limit`; products also
support `categoryId` and `status`. The stock list supports the same filters and
`lowStock=true`.

- `GET|POST /products`, `GET|PATCH|DELETE /products/:id`,
  `POST /products/:id/restore`
- `GET|POST /categories`, `PATCH|DELETE /categories/:id`
- `GET /inventory`, `GET /inventory/movements?productId=...`
- `POST /inventory/:productId/movements` for `stock-in`, `stock-out`, and
  absolute-count `adjustment` movements; each requires a reason.

Products carry bilingual names/descriptions, SKU/barcode, prices, unit, status,
and stock thresholds. Product deletion archives rather than removes records;
category deletion deactivates only unreferenced categories. Stock-changing
writes are immutable ledger entries in MongoDB transactions.

## Sales & Point of Sale API

The Web and Android POS clients use this same authenticated API. Checkout accepts
product IDs, quantities, a discount amount, payment records, and a client
idempotency key. The server reloads active product prices, calculates all totals,
checks permissions and current stock, then writes the sale, invoice, payment
snapshot, stock deductions, and linked stock movements in one MongoDB
transaction. Submitted client totals or prices are never used.

Sales configuration is server-owned:

- `SALES_CURRENCY` selects the three-letter invoice currency (defaults to `EGP`).
- `SALES_TAX_RATE_BPS` sets the tax rate in basis points (100 = 1%; defaults to
  `0`). Configure these only in the API environment.

Invoice numbers are unique, year-sequenced `APEX-YYYY-NNNNNN` identifiers.
Invoices and sale line snapshots preserve product names, SKUs, unit prices,
quantities, applied tax/discounts, currency, cashier, and payment details even
if a product is later archived or edited. Completed sales are immutable.
Invoice history can be filtered by date, payment method, invoice number, SKU,
or product name. Web invoices use the browser print layout; Android invoices
can be sent to the native print dialog.

Sales permissions:

- `sales:read` reads sales configuration, history, and invoice details.
- `sales:write` completes a checkout and deducts stock.
- `sales:discount` authorizes non-zero discounts.
- `sales:manage` is reserved for future sales administration.
- `purchases:read` reads purchase invoices, supplier choices, and product choices.
- `purchases:write` receives invoices and records supplier payments.

The `admin` role receives the current permission set, including these scopes,
so existing administrators do not require a separate permission migration.

Sales endpoints:

- `GET /api/v1/sales/config`
- `GET /api/v1/sales/products?search=...` (indexed SKU/barcode lookup plus
  product-name search)
- `POST /api/v1/sales`
- `GET /api/v1/sales`, `GET /api/v1/sales/:id`
- `GET /api/v1/invoices`, `GET /api/v1/invoices/:invoiceNumber`

## Purchases & Supplier Payments

The Web and Android purchase workspaces use the shared authenticated API and
the configured `SALES_CURRENCY`. Receiving an invoice snapshots the supplier
and product details, calculates totals on the server, updates stock and product
costs, writes linked inventory movements, and adds a supplier ledger entry in a
single MongoDB transaction. Supplier invoice references are unique per
supplier. Client idempotency keys are scoped to the actor and checked against
the request content to prevent duplicate receipts or payments.

Payments are recorded against a purchase invoice, cannot exceed its remaining
balance, and are included in the supplier ledger and currency-specific financial
summary. Supplier balances are calculated from purchase and payment records.
Historical purchase snapshots and ledger entries remain available if a supplier
is archived.

Endpoints:

- `GET /api/v1/purchases/config`
- `GET /api/v1/purchases/products?search=...`
- `GET /api/v1/purchases/suppliers?search=...`
- `GET /api/v1/purchases`, `GET /api/v1/purchases/:id`
- `POST /api/v1/purchases`
- `POST /api/v1/purchases/:id/payments`

Purchase reads and writes require `purchases:read` and `purchases:write`,
respectively. Atlas must be available as a replica set to execute the atomic
receipt and payment transactions.

## Expenses, Returns, Reports, and Settings

The API includes approved business-management modules:

- `GET|POST /api/v1/expenses`, `PATCH|DELETE /api/v1/expenses/:id`
- `GET|POST /api/v1/expenses/categories`
- `POST /api/v1/returns/sales`, `GET /api/v1/returns/sales`
- `POST /api/v1/returns/purchases`, `GET /api/v1/returns/purchases`
- `GET /api/v1/reports/summary`
- `GET|PUT /api/v1/settings`
- `GET /api/v1/reports/advanced`
- `POST /api/v1/customer-payments`
- `GET /api/v1/customers/:id/payments`
- `PATCH|DELETE /api/v1/expenses/categories/:id`

Expense, return, report, and settings operations are permission-protected.
Business currency and tax preferences are persisted in MongoDB and affect new
sales and purchases; existing invoices, purchases, and payments retain their
historical currency and amounts.

## Validation and builds

```sh
npm run typecheck
npm run build
npm run test --workspace @apex-pos/shared
npm run test --workspace @apex-pos/api
```
