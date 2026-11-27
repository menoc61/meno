# MenoCorp · Meno business brief
Date: 16 November 2026. Working product and commercial hypotheses, not validated market research.

## The constraint that shapes the business

At the provider's published rates, a standard realtime minute costs $1.20 and a fast minute $2.40 before Meno hosting, payment fees, support, taxes, chargebacks or refunds. An hour of uninterrupted standard processing costs $72 upstream. A low-price unlimited meeting subscription would lose money. Source: [official pricing](https://docs.platform.decart.ai/getting-started/pricing).

Start with creators who want short, permission-based character transformations and scene edits. The product is a live creative studio, not a claim that Meno trained an independent foundation model and not a promise of undetectable impersonation. Validate that buyers actually value a minute enough to cover its cost. Enterprise provider pricing or a later local model could change the economics; neither is assumed today.

## Product promise

Bring a clear portrait, choose Character swap, describe the visible change and preview it live. The camera provides movement; the reference provides appearance. Keep the branded interface focused on MenoSwap 1.0. Provider/legal notices remain accurate and separate from marketing navigation. Image quality, face visibility, lighting and network conditions affect results; exact likeness and a universal latency number cannot be promised.

The first paid scope is one person, one reference image, one camera and explicit consent to use the likeness. Object, background, style, VFX, removal and attribute edits are adjacent features, not seven separately maintained inference products. The studio licence is an account/device entitlement; credits pay for cloud usage.

## Proposed packs

One Meno credit initially corresponds to $0.01 of upstream usage cost. Standard usage spends 120 credits/minute; fast spends 240. Price and spend conversion are separate concepts and must be reviewed when upstream prices change.

| Pack | Retail USD | Credits | Standard minutes | Provider cost if fully consumed | Gross margin before fees |
|---|---:|---:|---:|---:|---:|
| Starter | $15 | 500 | 4.17 | $5 | 66.7% |
| Creator | $39 | 1,500 | 12.50 | $15 | 61.5% |
| Studio | $99 | 4,000 | 33.33 | $40 | 59.6% |

These are proposed prices, not a live offer or guaranteed profit. Fast usage halves the time but consumes the same value of prepaid credits. The ledger snapshots price/credit amount at checkout, so an admin edit cannot retroactively alter a purchase. Keep taxes, refund rights, local payment rules and contractual credit expiry explicit before launch. Do not advertise permanent credits without a liability and expiration policy; provider credits may expire under its terms.

Example: 100 Creator packs produce $3,900 gross sales and at most $1,500 of provider usage cost if every credit is consumed. The remaining $2,400 must cover payment fees, infrastructure, support, taxes and all other costs; it is not profit. Do not spend the cash reserved to fulfill unconsumed credits.

## Conversion and onboarding

1. Show a clear visual example, labelled illustrative.
2. Let a visitor explore the local camera without an account or paid processing.
3. For a reference person, ask for a sharp single-face portrait and permission to use the likeness.
4. Show the active rate before starting cloud generation. Fast mode requires an explicit choice.
5. Ask the user to create an account and choose credits; include a two-device Studio licence with a pack.
6. Local Cameroon buyers should use Notch Pay hosted XAF checkout; credit only a server-verified, idempotent payment. Card/bank-transfer buyers contact an administrator, who verifies payment and grants credits with an audit trail. The current repository only has Stripe test checkout; Notch Pay and the dedicated manual-payment record flow are not implemented yet.
7. Show authoritative wallet changes through a push channel and stop generation on exhaustion.
8. Explain OS camera output readiness honestly before claiming compatibility with call apps.

Steps 1–6 have UI/source support in this preview. Actual commercial session credit enforcement, provider usage reconciliation and reliable exhaustion shutdown against a real upstream session are launch blockers. The SDK's own insufficient-credit event is handled, but it is not a substitute for Meno's wallet enforcement.

## Operations and admin

Meno Control supports server-checked admin access, encrypted write-only provider keys, current account balances, credited/reserved totals, paid purchase totals, account suspension, audited credit adjustments, licence grant/revoke, credit-pack configuration, prompt templates and an audit log. Ordinary accounts cannot promote themselves. Initial administrator assignment is a deployment operation.

Next operational features, before accepting meaningful customer volume: account search/pagination beyond 100 records, refund/chargeback state transitions, support tickets, export/deletion workflows, session reconciliation, provider spend alerts, webhook retry dashboard, secret rotation runbook and backup restore drills. Do not expose root encryption or licence private keys to the general dashboard.

## Contracts and launch gates

The official API terms distinguish integration from resale, require written consent for certain third-party access/output distribution and require provider-related end-user disclaimers. Obtain a written commercial arrangement for this product rather than treating a UI feature name as a licence grant. Keep provider provenance/markers intact. See `PROVIDER-LICENSING.md` and the [official API terms](https://docs.platform.decart.ai/resources/api-terms).

Commercial launch requires: provider agreement; production terms/privacy/support contacts; secure metering and reconciliation; TLS pins/rotation; signed updater; signed OS camera components and installers; actual hardware testing; Notch Pay production verification for XAF plus a tested refund/reconciliation path; tax setup; a budget and abuse/chargeback policy. Production startup and real Stripe keys are deliberately gated in this build. See `EGM-DELIVERY-BRIEF.md` for the sequenced commerce and operations work.

## What to validate next

Run observed sessions with consenting adults and diverse reference photos. Track likeness retention, temporal consistency, glasses/hair/hand occlusion, mouth movements, head rotation, first-frame time and glass-to-glass latency. Collect feedback on a proposed paid session only after showing its price. Establish willingness to pay and repeat usage before spending on broad acquisition. Avoid fabricated testimonials, user counts or conversion forecasts.
