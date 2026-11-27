# EGM delivery brief · Meno commerce and live studio

Updated 20 November 2026. Working scope captured from the product owner's messages and the current repository. This brief is an engineering plan; it is not evidence of a provider contract, production credentials, or a live payment integration.

## Product intent

Meno sells USD-denominated credit packs as its primary offer and supports XAF for local Cameroon customers. Meno's operator buys upstream Decart/Lucy capacity in bulk, then allocates customer-facing Meno credits against actual usage while keeping a configurable margin. Local Mobile Money checkout should use Notch Pay. Card and bank-transfer customers contact an administrator, who records payment context and grants credits manually. Administrators need per-client usage, provider capacity/cost, payments, credit movement, and actionable notifications in one operational view.

The studio should feel like a responsive creative product through restrained micro-interactions, live camera feedback, and clearly labeled illustrative footage. Illustrations and stock video must never be represented as real Meno or Lucy generation results. All motion must respect reduced-motion settings and preserve keyboard and touch operation.

## Existing verified foundation

- USD credit packs, an atomic wallet ledger, reservations/settlement, Stripe test checkout and signed idempotent webhooks.
- Admin account/credit adjustments with an audit reason, configurable packs, encrypted write-only provider key storage, and daily credit activity charts.
- User daily credit usage history; admin active-session metadata and activity chart.
- Landing page 3D look selector, ScrollExpand, reduced-motion handling, illustrative concept film, and a new disclosed stock-footage reel.
- Rust workspace tests, browser flows, standalone admin, and root frontend builds have passed before this brief; this change set is revalidating the root frontend and added reel flow.

## Decisions captured

1. USD is the primary display and offer currency; XAF must be available to Cameroon buyers.
2. Notch Pay is the requested local Mobile Money provider. Its current developer overview documents MTN MoMo and Orange Money in XAF, hosted checkout, a payment API, and HMAC-SHA256 webhook signatures in `x-notch-signature`.
3. Card/bank-transfer handling is admin-assisted: customer contacts admin, admin verifies the receipt outside the app, then records the payment and grants credits in one audited transaction. This stores evidence and ledger movement; it does not collect payment details or charge/refund a card or bank account.
4. The pasted Decart-looking credential must not be stored in source, tests, logs or chat output. Rotate it if valid; configure its replacement only through the existing encrypted write-only secret setting.
5. Customer credit price, margin formula, USD/XAF conversion rule, provider credit balance endpoint, and local provider agreement are not yet defined/verified. Keep those values explicit and server owned; do not infer a live exchange rate or call a demo figure a profit guarantee.

## Implemented improvements · 20 November 2026

- Landing reel: two sourced clips are labeled as unaltered examples, user-started and never shown as Meno/Decart results; the source notice and page generator include them.
- Admin account discovery: server-side email-prefix search, validated keyset cursor and 25-row default pages (100 maximum); cursor ordering is stable across matching timestamps. A PostgreSQL pattern-operator index supports the normalized email prefix, and the authenticated admin BFF forwards filters.
- Admin build/typecheck and unit tests pass; the SQL prepared and ran against the local database. The new Rust route/migration still need a Cargo compile and API integration run in an environment with Rust installed.

## Implemented in the current continuation

- Added migration `0007_notchpay_xaf.sql` with independently configured integer XAF pack prices, provider/currency order snapshots, unique provider references and payment IDs, payment-state constraints, and an idempotent Notch Pay event journal.
- Added an XAF customer price selector, hosted Notch Pay sandbox checkout route, HTTPS allowlist for the returned hosted checkout URL, signed raw-body webhook verification, server-side transaction lookup, amount/currency/reference/payment-ID checks, single-transaction wallet crediting, and a status-only return page. Retries preserve the original pack/price/credit snapshot.
- Added admin XAF pack-price editing, separate paid USD and XAF totals, and Notch Pay configuration visibility. Added sandbox environment variable names to `.env.example`.
- Added a unit test for exact-body Notch Pay HMAC validation. The integration remains sandbox-only: no merchant credentials, sandbox payment, provider webhook delivery, or Cargo compile was available in this workspace check.

## Operations continuation · 20 November 2026

- Added migration `0008_finance_notifications.sql` for admin-assisted card/bank payment records, completed external refund records, per-user/admin notification inboxes, and provider balance observations with an explicit source and alert threshold.
- Added atomic admin workflows linking the customer, payment amount/currency, external transaction reference, Meno credits, verifying admin, verification note and business reason. Admin writes serialize by idempotency key; conflicting retries and reused external references return conflicts. No card/bank credentials are collected. Refund recording requires an externally completed refund, unique reference and available wallet credits; Meno does not issue the refund.
- Added customer activity/inbox APIs and UI; per-account finance history and forms; admin finance/reconciliation and notification pages. Supported purchase, usage settlement, adjustment, refund, supplier observation and client-reported diagnostic events create durable notifications with their source transaction.
- Supplier cost is explicitly `not_measured`; balance history is operator-entered from statements and labeled manual. Browser-reported session failures are diagnostic hints, not billing evidence. Durable provider job results and authoritative supplier cost are still missing.
- Added an admin CSV activity export for a validated, bounded date range, combining purchases, completed refunds, settled usage, and credit adjustments. The Next BFF keeps the file behind the existing admin session check, escapes CSV cells and mitigates spreadsheet formula injection. Refunds export as negative amounts/credits; purchase prices remain in minor units (USD cents or whole XAF). Credit adjustment rows do not claim a specific operator/reason because the ledger schema does not link each adjustment row to its audit row unambiguously. CSV quoting/formula-safety helper tests pass; the added Playwright scenario is typechecked and discovered but awaits a full-stack run.
- Added an authenticated customer statement endpoint and account-modal CSV download for a selected date range. It includes the customer's own purchases, completed refunds, settled usage and adjustments, caps the range at 367 days and the result at 10,000 rows, and keeps signed refund/debit values. The statement SQL executed against local PostgreSQL; integration assertions cover ownership data, refund signs and invalid/oversized ranges but await a full-stack run.
- Added a five-minute backend scan that creates one durable admin inbox alert per payment left pending/processing over 30 minutes. The scan uses each recipient's unique notification event key and is idempotent. Existing Notch Pay failure notifications, operator-recorded low-balance alerts and client-reported session diagnostics remain distinct evidence types. The scan SQL passed a local transactional deduplication smoke check; it does not create authoritative Lucy job failures.
- Email verification and password reset are still outstanding. The auth model has no email delivery adapter or token lifecycle; choose and configure a transactional mail sender before enabling those flows. Do not require unverified email in a production environment until delivery and recovery tests pass.
- `cargo check -p meno-backend --locked --offline` passes with `SQLX_OFFLINE=true`; migrations `0001`–`0008` also applied successfully to a temporary PostgreSQL database. Root Vite build, admin production build/typecheck and the original 2 admin unit tests passed. A focused direct API smoke run passed for USD/XAF grants, concurrent idempotency, duplicate references, refunds, wallet/finance totals, audit linkage and activity/inbox persistence after sign-out. The equivalent Playwright/Next BFF scenario passes discovery and strict TypeScript checking but has not run in a browser against the full stack. Decart resale/token distribution and the Notch Pay merchant model require written provider consent; see `LIVE-LAUNCH-RESEARCH.md`.

## Implementation sequence and acceptance checks

### A. Commerce domain and pricing

- Keep the Meno wallet unit independent from Decart credits and currency.
- Add immutable order snapshots: pack/version, integer amount, currency, Meno credits, source channel, payment/provider reference and state.
- Store USD as cents and XAF as integer whole francs; never convert by floating point. A server owned quote specifies conversion source/time/markup and expiry when XAF prices are derived from USD.
- Use deterministic checkout idempotency. Do not credit the wallet on a browser redirect.
- Manual grants need a unique transaction reference, payment method, receipt note, actor, reason and idempotency; duplicate grant requests must return the original result.

Acceptance: unit/integration tests for XAF integer amounts, quote expiry, pack price changes after order creation, duplicate callbacks/grants, amount/currency mismatch, and unauthorized admin access. No live money is needed for these tests.

### B. Notch Pay adapter

- Create payment server-side using the public payment key; keep private/transfer key separate and do not expose it to the browser.
- Use a persisted random reference and redirect only to the HTTPS `authorization_url` returned by Notch Pay.
- Handle the customer return as a status page only. Verify payment server-side and/or validate the webhook's exact raw body HMAC-SHA256 with constant-time comparison before fulfillment.
- In one database transaction, confirm reference, expected user, XAF amount, currency and complete status; record provider event idempotently; transition the order once; then add wallet credits and notify.
- Keep Stripe test checkout isolated until Notch Pay sandbox coverage passes. Start with test keys/test mobile-money numbers, then perform a merchant-owned low-value live smoke test before production is opened.

Acceptance: forged signature, duplicate webhook, replay, pending/failed/cancelled transaction, wrong amount/currency/reference, and callback-before-webhook tests leave the ledger unchanged. A confirmed transaction credits once even if delivery is repeated.

### C. Provider usage and credit economics

- Introduce durable generation jobs and an append-only usage record keyed by upstream session/job ID.
- Record actual active generation time/rate, upstream cost/credit consumption, Meno debit, provider result and reconciliation state. Do not equate API calls, elapsed wall time or client-reported time with billable generation time.
- Reserve customer Meno credits before starting. Settle actual metered cost on completion; release unused reserve on clean stop; use a recovery worker for interrupted jobs and provider callbacks.
- Show bulk account balance only when supported by an authenticated provider endpoint or a deliberately recorded manual statement. Label last observation time/source; alert on configured threshold. Never estimate a live balance from the pasted key.
- Make the margin and Meno credit conversion server-configured, audited and versioned. Add an admin preview of cost, payment fees, margin and customer minutes before activating a pack.

Acceptance: concurrent jobs cannot overspend a wallet; duplicate provider events do not double-settle; crash/retry reconciles once; exhausted wallet terminates or blocks upstream processing; supplier cost and customer credit movement reconcile to a documented rounding rule.

### D. Operations, analytics and notifications

- Keep Bklit visualizations tied to backend aggregates. Add separate revenue/refunds, Meno credit movement, provider active seconds/cost, provider balance snapshots and per-client usage only when the underlying durable records exist.
- Use a persisted event/outbox for payment, grant, consumption, provider failure, low-balance, refund and reconciliation alerts. Deliver through an in-app history and existing push channel, with unread/read state and retry visibility.
- Admin dashboards must distinguish measured values, stale snapshots, and configuration. Do not imply uptime history or provider balance data that is not collected.

Acceptance: each notification links to a persisted source record; retrying delivery never repeats a financial mutation; account filters respect admin authorization and pagination.

### E. Experience and maintainability

- Keep marketing motion separate from the video/data path; use CSS/GSAP or lazy islands for scroll and illustration work. Keep camera preview and SDK startup free of homepage animation imports.
- Add component examples to `docs/MOTION-COMPONENTS.md`; record third-party media/component sources and preserve notices.
- Add reduced-motion, narrow viewport, keyboard, loading, empty, error, and live-state UI checks alongside existing core browser scenarios.

Acceptance: production builds, backend suite, admin unit suite, integration suite, reduced-motion/mobile browser checks, package archive integrity, and a final manual route list all pass. Report missing hardware/provider/live-payment conditions separately from local software checks.

## External verification

- Notch Pay overview/API flow and signature description: [Developer overview](https://www.notchpay.co/developers), [quickstart](https://developer.notchpay.co/get-started/quickstart), [webhook security guide](https://developer.notchpay.co/guides/webhooks/security).
- Stock clips: source URLs and reuse notes are in `THIRD_PARTY_NOTICES.md`.
- Decart commercial terms and current pricing are documented in `PROVIDER-LICENSING.md`; obtain written approval for the actual Meno resale/token flow before enabling paid provider use.

## Current release boundary

The current app remains a preview. Notch Pay has a sandbox implementation and dual-currency pack catalog, but those flows have not yet been run against merchant sandbox credentials. Manual payment/refund records and durable in-app notifications compile, and migrations `0001`–`0008` apply to an isolated local database. The authenticated manual-payment/refund/inbox endpoints passed a focused API smoke run; the browser scenario in `tests/control-next.spec.ts` still needs a full-stack run. The admin and customer finance exports are implemented; their SQL ran against local PostgreSQL, UI builds/typechecks pass, and CSV safety tests pass. The overdue notification SQL passed a deduplication smoke check. The newly changed Rust handlers and scheduled scanner have not compiled or run here because Cargo is unavailable. Email verification/password reset still need a configured transactional sender and tested token flows. Notch Pay sandbox checkout has not run with merchant credentials; live payment credentials and written provider permission are absent. Provider usage reconciliation, authoritative Lucy job records, supplier-cost measurement and certificate pinning remain unfinished. Existing Stripe flow remains test-only. Do not remove production gates until the matching acceptance checks and external approvals are complete.
