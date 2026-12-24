# LIPAPay: customer app (foundation, demo mode)

Built from the Figma file "LIPAPay — Fintech Platform Prototype". **No real money, SMS or provider is connected.**

## Run
    python3 server.py          # http://localhost:8000, needs Python 3.9+, nothing to install with SQLite
    python3 -m unittest        # backend tests
    python3 e2e.py             # browser walk-through (needs Playwright; see the file header)

Demo account: 999 228 985, PIN 1234. Demo recipient: 810 000 001.
Mobile money test numbers: ending 000 is declined, ending 999 is pending for 8 seconds.

## Put it online (Supabase database + Render server + phone app)
The server uses a local SQLite file unless `DATABASE_URL` is set, then it uses PostgreSQL.
Supabase holds the data; Render (or any Python host) runs `server.py`.

1. Supabase: create a project and save the database password. **Connect > Session pooler** gives the address
   (`postgresql://postgres.PROJECT:PASSWORD@...pooler.supabase.com:5432/postgres`). Add `?sslmode=require`.
2. Render: **New > Blueprint**, choose this repository, enter `DATABASE_URL` and `LIPA_STAFF_PIN`.
   Tables are created on the first start, in a private schema called `lipapay`.
3. Phone app: `python3 build_demo.py && LIPA_SERVER_URL=https://YOUR-APP.onrender.com python3 make_mobile.py`,
   then `cd mobile && npx cap sync` and build as usual.

With `DATABASE_URL` set, skip sign-in is off (`LIPA_OPEN=1` turns it back on). This is still a **test system**:
money is simulated, sign-up and reset codes are shown on screen (no SMS), and the demo customer's PIN is 1234.
A free Render service sleeps when unused, so the first visit can take about a minute.

Tests against PostgreSQL: `LIPA_TEST_PG=postgresql://... python3 -m unittest`

## Portals: how the roles connect
- **Customer → merchant:** payments, invoices and links appear in the merchant portal. The merchant can refund with their PIN.
- **Merchant → admin:** asks to be paid out; the admin records the bank reference under Settlements.
- **Agent → customer:** cash in and cash out change the customer's wallet and notify them.
- **Agent → admin:** asks for float; the admin approves or declines under Agents. Commission can be moved into float.
- **Merchant / agent → admin:** support messages, answered under Support messages.

## Customer care, agents and email
- **Customers:** open a customer for ID, photo, contact details, transactions, blocked transfers, PIN help, returning a payment (owner only) and PDF/email transcripts.
- **Agents:** create, validate, set permissions and a per-operation limit, add float, monitor cash operations and activity.
- **Email:** set `LIPA_MAIL_USER` (a Gmail address) and `LIPA_MAIL_APP_PASSWORD` (a Google app password, which needs 2-Step Verification) and the server sends reset codes and transcripts itself; reset codes are then no longer shown on screen. Without them the administrator gets a ready draft to open in Gmail and send.

## What works
Sign-up with code and PIN, sign-in, PIN reset, wallet balance, LIPA transfers, simulated mobile money,
merchant, bill and airtime payments, fee review, PIN confirmation, receipts, history, offers, tariffs.

## Not built yet
Camera QR scan and QR images, biometrics, KYC, applied discounts, CDF wallets, French or other languages,
bank settlement, developer API, editing of fees, rates, staff or settings.

## Required before real users
- Licensing and regulatory approval for the DRC, KYC/AML checks, transaction limits.
- Real provider and SMS integrations with signed webhooks and reconciliation. Run with LIPA_DEMO=0 to hide codes
  (there is then no way to receive them until an SMS gateway is added) and remove the seeded accounts.
- PostgreSQL, a production web server with HTTPS, rate limiting per IP and device, audit logs, monitoring.
- Stronger account protection: 6-digit PIN or device binding, secure cookie sessions, no account-exists message at sign-up.
- A real legal Terms of Service and Privacy Policy, and an independent security review.

## Changes from the Figma design
- Mobile money fee on $125 is $1.88 (1.5%, as on the tariffs screen), not $1.50.
- The bottom navigation highlights the current tab.
- Added review, PIN, result and reset-PIN screens.

## Portals and screen map
`/admin` (admin 990 000 001, merchant 990 000 002, agent 990 000 003, PIN 4826) and `/map.html` (links to all screens).
Payment requests, invoices and links create a code another demo customer can pay. Agents can do cash in and cash out.
KYC, dispute and offer tables in the admin portal are sample data.

In demo mode the app opens straight into Frank's wallet and the portals have one-click entry. LIPA_DEMO=0 turns this off.
Sign-in is currently skipped in demo mode; add `?signin=1` to the address to use it.

## Front end (React)
Source is in `ui/` (React 19, Vite, lucide-react icons, Inter bundled). The server serves the build in `web/`.
    cd ui && npm install && npm run build
Then `python3 build_demo.py` refreshes the offline `demo.html`.

## The app and the administrator page

They are separate files that share one server and one database:

| Address | Files | Who |
|---|---|---|
| `/` | `web/index.html`, `web/assets/app.js`, `app.css` | customers |
| `/admin` | `web/admin.html`, `web/assets/admin.js`, `admin.css` | staff, merchants, agents |

Set `DATABASE_URL` to keep the records in Supabase. Sign-in is then required on both pages.
After changing anything in `ui/`, run `npm run build` there, then `python3 build_demo.py` for the offline demo.
