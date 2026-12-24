# LIPAPay: customer app (foundation, demo mode)

Built from the Figma file "LIPAPay — Fintech Platform Prototype". **No real money, SMS or provider is connected.**

## Run
    python3 server.py          # http://localhost:8000, needs Python 3.9+, nothing to install
    python3 -m unittest        # backend tests
    python3 e2e.py             # browser walk-through (needs Playwright; see the file header)

Demo account: 999 228 985, PIN 1234. Demo recipient: 810 000 001.
Mobile money test numbers: ending 000 is declined, ending 999 is pending for 8 seconds.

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
`/portal.html` (admin 990 000 001, merchant 990 000 002, agent 990 000 003, PIN 4826) and `/map.html` (links to all screens).
Payment requests, invoices and links create a code another demo customer can pay. Agents can do cash in and cash out.
KYC, dispute and offer tables in the admin portal are sample data.

In demo mode the app opens straight into Frank's wallet and the portals have one-click entry. LIPA_DEMO=0 turns this off.
Sign-in is currently skipped in demo mode; add `?signin=1` to the address to use it.

## Front end (React)
Source is in `ui/` (React 19, Vite, lucide-react icons, Inter bundled). The server serves the build in `web/`.
    cd ui && npm install && npm run build
Then `python3 build_demo.py` refreshes the offline `demo.html`.
