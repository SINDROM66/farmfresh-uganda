# FarmFresh Uganda

FarmFresh is a Kampala-focused fresh-food marketplace prototype. It includes a test catalog, customer checkout and order history, supplier onboarding and inventory, admin supplier review, persistent in-app notifications, weekly basket subscriptions, and a replaceable server-side payment provider adapter.

## Run the demo

```bash
npm install
npm run dev
```

Use Node.js 20.19+ (or a current supported LTS release) for the Vite toolchain.

Open the Vite URL and choose **Sign in → Continue as ...**. Demo actions are saved in that browser's local storage:

- **Customer**: browse, add products, check out, review orders, subscribe to a basket.
- **Supplier**: manage the sample butchery inventory and update matching order statuses.
- **New supplier**: submit a test application, then switch to Admin and approve or reject it.
- **Admin**: review the seeded pending application, hide/publish listings, and monitor test orders.

Use **Reset demo data** from the demo account page to restore the starter catalog. The demo never charges money and should not be used to store customer personal data.

## Product photos

The sample catalog uses bundled Unsplash photos under the [Unsplash License](https://unsplash.com/license). They are representative demo images and may not depict the exact product, supplier, or Ugandan source. Replace them with supplier-approved product photos before taking real orders. Suppliers can provide an HTTPS photo URL when adding a product; existing products use the bundled photo defaults when `image_url` is empty.

| Asset | Photo source |
|---|---|
| Leafy greens | [Unsplash photo](https://images.unsplash.com/photo-1576045057995-568f588f82fb) |
| Tomatoes | [Unsplash photo](https://images.unsplash.com/photo-1546094096-0df4bcaaa337) |
| Fish | [Unsplash photo](https://images.unsplash.com/photo-1510130387422-82bed34b37e9) |
| Beef | [Unsplash photo](https://images.unsplash.com/photo-1607623814075-e51df1bdc82f) |
| Whole chicken | [Unsplash photo](https://images.unsplash.com/photo-1587593810167-a84920ea0781) |
| Mangoes | [Unsplash photo](https://images.unsplash.com/photo-1553279768-865429fa0078) |
| Avocado | [Unsplash photo](https://images.unsplash.com/photo-1523049673857-eb18f1d7b578) |
| Broccoli | [Unsplash photo](https://images.unsplash.com/photo-1459411621453-7b03977f4bfc) |
| Carrots | [Unsplash photo](https://images.unsplash.com/photo-1445282768818-728615cc910a) |

## Connect Supabase for shared accounts and data

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql). It creates the tables, roles, row-level security policies, RPCs, notifications, and seed products/suppliers/baskets.
3. In the Supabase dashboard, copy the **Project URL** and **anon/public key**.
4. Create a local `.env` based on [`.env.example`](./.env.example):
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
   PAYMENT_PROVIDER=mock
   ```
   The service-role key is server-only. Never put it in a `VITE_` variable, source file, or GitHub.
5. In Supabase Authentication, configure email delivery and the allowed redirect URLs for localhost and the Vercel domain. For a test project, email confirmation can be disabled to simplify test sign-up.
6. Create an account in the app. Supplier sign-ups create a pending supplier application; products are not public until an admin approves the supplier.
7. Promote your own test account to administrator from the Supabase SQL Editor:
   ```sql
   update public.profiles
   set role = 'admin'
   where lower(email) = lower('YOUR_ACCOUNT_EMAIL');
   ```
   Do not expose an admin role selector in public sign-up; the database trigger only accepts customer or supplier roles.
8. For local Supabase-backed API testing, install the Vercel CLI (`npm install --global vercel`), sign in (`vercel login`), then run `npm run dev:vercel`. Vite alone serves the front end but does not execute Vercel Functions.

Without the VITE Supabase variables, the app uses the browser-local demo backend. Supabase mode gives shared, persistent users, products, inventory, orders, subscriptions, and notifications.

## Deploy and configure Vercel

The GitHub repository is connected to Vercel. Add the required variables under **Vercel → Project → Settings → Environment Variables**:

| Variable | Scope | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Build + Runtime | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Build + Runtime | Public Supabase anon key; protected by RLS |
| `SUPABASE_URL` | Runtime | Server-side Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Runtime only | Private server key used by payment Functions |
| `PAYMENT_PROVIDER` | Runtime only | `mock` until a provider is contracted |

After adding or changing environment variables, redeploy so the build and Functions receive them. The application build command is `npm run build`; Vercel publishes `dist`.

## Payment provider adapter

The default provider is `mock`. It can create a test payment intent and the `confirm-demo` endpoint is available only while `PAYMENT_PROVIDER=mock`. It marks test orders paid but never charges a customer.

Payment integration code lives under [`api/payments/`](./api/payments/) and the provider contract is in [`api/_lib/payments.js`](./api/_lib/payments.js). Provider secrets belong only in Vercel server environment variables. The included `http` adapter expects:

- `POST {PAYMENT_API_URL}/payments` with a server-side bearer key and idempotency key.
- A JSON response with `reference`, `status` (`pending` or `succeeded`), and optional `checkout_url`.
- A webhook to `/api/payments/webhook` signed as `sha256=<hex HMAC-SHA256>` in `x-payment-signature`, with JSON fields `event_id`, `reference`, and `status` (`succeeded`, `failed`, or `refunded`).

Payment APIs differ. For a chosen gateway, implement or adjust the adapter's request/response mapping and webhook normalization; the customer and supplier UI does not need to be rewritten. Keep mock mode enabled until the provider credentials, settlement, refund, and webhook settings are ready.

## Test and build

```bash
npm test
npm run build
```

This is a functional prototype, not a live payment or logistics operation. Seed suppliers, product availability, fees, delivery estimates, and subscription prices are test data and must be replaced with agreed operating values before launch.
