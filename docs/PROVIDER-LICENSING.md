# Provider licensing and commercial feasibility

Reviewed 16 November 2026. Research for MenoCorp’s proposed **MenoSwap 1.0** offering; this is not a legal approval or an executed provider agreement.

## Branding is separate from redistribution rights

Decart’s API Terms, updated 26 July 2026, permit integration into a developer application, but distinguish that from independently reselling access. Section 3.6(c) requires prior written consent for providing the API/models/output to third parties. Obtain written confirmation covering Meno’s paid desktop product and its token flow before commercial activation. The opening scope also specifies business/professional use; confirm the intended consumer audience in the order form. [API Terms, definitions, §§2.1, 3.6](https://docs.platform.decart.ai/resources/api-terms)

**MenoSwap 1.0 can be the product-facing feature label; that does not make MenoCorp the underlying model’s developer or owner.** Ordinary controls need not expose implementation details, but source/authenticity must not be misrepresented, provenance markers must remain intact, and end-user terms must include the provider disclaimer. Privacy notices/consents must address the actual processing chain. Default input/output training permissions also require examination against the DPA and negotiated order form. [API Terms, §§2.3, 3.2, 3.7, 8.1](https://docs.platform.decart.ai/resources/api-terms)

Do not describe this product as an independently trained MenoCorp model, remove provider watermarks, or promise confidential/non-training processing without contractual support.

## SDK license is not the model/API license

The published `@decartai/sdk` **0.2.14** package identifies its license as **MIT**, and its bundled `LICENSE` credits **DecartAI, 2025**. MIT permits commercial distribution/modification of the SDK subject to retaining its copyright and license notice. Include that notice in installer third-party notices. This does not grant separate rights to hosted models, trademarks or commercial API resale.

Primary artifacts inspected: `@decartai/sdk@0.2.14` [`package.json`](https://unpkg.com/@decartai/sdk@0.2.14/package.json) and [`LICENSE`](https://unpkg.com/@decartai/sdk@0.2.14/LICENSE), also present in the downloaded package. The package points to the [official SDK repository](https://github.com/DecartAI/sdk). Audit other bundled dependencies separately; this note is not a complete software bill of materials.

## Unit economics before setting Meno retail prices

The published 720p realtime price for Lucy 2.6 is **$0.02/active generation second standard**, **$0.04/second fast**. One provider dollar equals 100 provider credits. Thus direct provider cost is **$1.20/minute standard** or **$2.40/minute fast**. Account/order-form prices may differ. [Official pricing](https://docs.platform.decart.ai/getting-started/pricing)

| Illustrative retail design | Provider cost | Margin before all other costs |
|---|---:|---:|
| Sell standard generation at $2/min | $1.20/min | $0.80/min, 40% |
| Sell fast generation at $4/min | $2.40/min | $1.60/min, 40% |
| Sell 1,000 Meno credits for $10 and charge 2 credits/sec standard | $10 per 500 seconds | $0, 0% |

The last row matches the initial prototype’s credit scale and would be unprofitable after payment fees, tax, support and infrastructure. **Do not ship that prototype SKU as a validated business plan.** Separate Meno credit units from provider credit units; show estimated minutes at the selected speed. Use metered packs with a positive margin and a disclosed fast-mode multiplier, avoiding “unlimited” plans until negotiated costs and concurrency limits support them. These are arithmetic scenarios, not approved retail prices.

## Commercial launch gates

1. Written provider consent/order form for the exact paid integration, audience, branding and short-lived token distribution.
2. Reviewed Meno EULA, privacy notice, end-user provider disclaimer, refund/tax policy and consent flow; no claim that a branded name hides legally required information.
3. Validated retail economics, server-owned price catalog, signed Stripe webhooks, and actual provider usage reconciliation before reserve/consume/refund bills customers.
4. Distinct Meno software entitlements: account ownership, device seats, expiry/revocation, and signed license validation. An app license cannot grant rights absent from the provider contract.
5. Third-party notice/SBOM audit and OS driver redistribution/signing permissions. Native driver rights are separate from SDK and model rights.
