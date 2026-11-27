# Meno launch: provider permissions and live-payment prerequisites

**Research date:** 20 November 2026  
**Scope:** Public first-party terms and technical documentation for Meno's proposed Lucy/Decart-backed live camera transformation service and Notch Pay XAF checkout. This is a vendor diligence note, not legal advice or proof of account-specific approval.

## Decision summary

**Do not enable paid Lucy/Decart access until Decart gives written approval for Meno's exact customer and credit model.** The current API Terms expressly forbid selling, sublicensing, or otherwise providing the API, models, or output to third parties without prior written consent; they also say access is for use inside the developer's application, not independent third-party use. Meno's account-level credit packs may or may not qualify as an integrated application service under that boundary. Public language does not resolve this business-model question.

**Do not enable live Notch Pay collections until the merchant is verified and Notch Pay confirms the declared Meno activity and website.** Notch Pay's merchant terms require business verification and say a merchant may not use their services on behalf of a third party or resell them without written consent. It is unclear from the public text whether selling Meno's own SaaS access while calling Lucy through Meno is considered an own-service sale or third-party payment processing. Ask Notch Pay to confirm in writing that Meno's described arrangement is acceptable.

Neither provider permission, merchant approval, production credentials, nor any live transaction has been verified in this repository.

## Decart / Lucy

The Decart API Terms (last updated 26 July 2026) define a Developer Application as an application that interacts with or incorporates the API, but say Services may not be sublicensed, resold, or otherwise made available to a third party for independent use. They grant a limited, revocable, non-transferable, non-sublicensable integration license. A separate restriction prohibits selling, sublicensing, or otherwise providing the API, models, or output to third parties without Decart's prior written consent, and disallows an endpoint that lets third parties integrate the model into their own products. This is why Meno needs a written determination specific to: account-owned Meno credits, paid generations for end users inside Meno, and whether output can be saved/exported or used in client work. [API Terms §§1–3](https://docs.platform.decart.ai/resources/api-terms)

The API Terms also state that Developer is responsible for end-user use, safety controls, content moderation, consent and rights for submitted likenesses, user disclosures, transparency obligations and terms/privacy notices consistent with Decart terms. They require Decart to be named as not responsible for Meno's application, outputs, products/services or customer relationship. The Terms say that video/photo/likeness inputs require all necessary permissions. [API Terms §§3–4](https://docs.platform.decart.ai/resources/api-terms)

Decart's AUP applies to developers, integrators and resellers; it requires appropriate moderation, reporting, human review of edge cases and age gates as appropriate. It prohibits non-consensual impersonation and requires AI/deepfake disclosure when legally required, preservation of machine-readable marks, and an internal process to identify disclosure obligations. Meno should implement consent capture, report/removal handling, restricted-use moderation and disclosure notices before live launch. [Decart AUP](https://docs.platform.decart.ai/resources/aup)

The API Terms include a DPA; Decart identifies itself as a processor for submitted personal data and gives an account for end-user content processing, including real-time modification. The developer remains responsible for the legal basis and consent/disclosures. The Terms state inputs/outputs are not confidential and permit use for service improvement/model training. Review this with counsel and decide whether the face/video data, customer commitments and disclosure language are acceptable before sending real customers' camera inputs. [API Terms §§2, 4; DPA](https://docs.platform.decart.ai/resources/dpa)

The Terms describe provider credits as purchased in advance, non-refundable/non-transferable, and expiring after 12 months unless an Order Form sets another period. The developer is responsible for monitoring balances; Decart may change credit consumption rates/pricing for future credits. Ask for an Order Form covering bulk-credit pricing, expiration, usage/billing records, service-level expectations and any resale/integration permission. [API Terms §5](https://docs.platform.decart.ai/resources/api-terms)

## Notch Pay

Notch Pay's Merchant Terms (last updated 1 November 2026) describe Cameroon MTN/Orange Mobile Money collection in XAF and provide a test mode. Live payments require identity, representative/beneficial-owner and business verification. The terms state that the service is for businesses, associations and sole traders established in Cameroon; Notch Pay may refuse or limit activation. Confirm that Meno's legal entity meets this criterion and submit the requested registration, tax, identity and proof-of-activity materials through the merchant dashboard. [Merchant Terms §§3–6](https://notchpay.co/policies/merchant-agreement)

The merchant must declare its business, website and app to Notch Pay before collecting; disclose merchant identity, total price, sale/delivery/refund conditions and support contact before payment; handle complaints/refunds; and retain proof of service delivery for at least 12 months, providing it within seven days of a request. For digital credits, retain payment confirmation, invoice/customer receipt, wallet-ledger credit, and a usage/access record linked to the order. Merchant Terms state 2.5% on successful Mobile Money collections, rounded up to the next XAF, with payment fees still due on refunded payments. Reconfirm current pricing in the merchant dashboard or a written agreement. [Merchant Terms §§7, 11, 13–14 and pricing schedule](https://notchpay.co/policies/merchant-agreement)

Most relevant to Meno, §7 says the merchant may not use Notch Pay on behalf of a third party or resell its services without Notch Pay's written consent. Public terms do not tell us whether Meno selling its own SaaS/credit pack while using an upstream AI supplier constitutes this prohibited arrangement. Before live checkout, send Notch Pay a short description of Meno's merchant entity, Meno-owned product, end-customer flow, XAF packs and fulfillment, and obtain written acceptance. The terms also require the site's checkout disclosures and permitted activity to match the verified merchant account. [Merchant Terms §§1, 7](https://notchpay.co/policies/merchant-agreement)

For the existing integration, Notch Pay's official quickstart says test keys begin `test_`, live keys do not; it directs developers to verify status server-side and recommends webhook notifications because customers may close the return page. Its webhook guidance specifies HMAC-SHA256 over the raw payload using the webhook hash in `x-notch-signature`, constant-time comparison, and separate sandbox/live hashes. Before production, register the HTTPS webhook on the merchant account, test valid and invalid signatures in the dashboard, then switch to merchant-owned live API and webhook credentials in the deployment secret manager. [Quickstart](https://developer.notchpay.co/get-started/quickstart), [Webhook verification](https://developer.notchpay.co/get-started/webhooks/verify), [Webhook setup](https://developer.notchpay.co/get-started/webhooks)

## Concrete launch gate

1. Obtain a written Decart answer/order form authorizing the exact Meno-integrated end-user and credit-pack model; clarify pricing, bulk allocation/expiry, use-of-output, metering evidence, retention/training, and technical/financial support.
2. Obtain written Notch Pay acceptance of Meno's named merchant entity, declared sites/apps, product and customer payment flow; finish business/beneficial-owner verification and confirm fees, refund handling, payout terms and any volume limits.
3. Have counsel review Cameroon customer/consumer terms and privacy/data-processing disclosures, Decart's developer-facing terms requirements, AI/likeness consent and deepfake disclosure obligations, refund promises, tax treatment, and user media retention/deletion policy.
4. Before production, finish the persisted payment/usage/history/reconciliation records and outbox notifications so Meno can evidence both payment and delivery; provide Notch Pay the requested support, terms, contact and refund details.
5. Configure live credentials/webhook hashes only in production secrets. Keep test/live credentials separate; assert server-side key-mode and webhook-mode consistency at startup. Never send provider keys to a browser or desktop bundle.
6. Run end-to-end sandbox cases (success, pending, fail, duplicate webhook, wrong amount/currency/ref, refund, webhook outage/recovery), then a merchant-authorized low-value live transaction and refund/reconciliation smoke test. Verify receipts, wallet ledger, user activity, admin finance totals, webhook retries and support evidence before enabling general access.

## What public documentation does not settle

- Whether Decart will consent to Meno selling customer credit packs for end-user generation in the described app, or what commercial/volume Order Form applies.
- Whether Notch Pay will classify the exact Meno payment model as an own-service sale or a prohibited third-party/resale use; approval is merchant/account specific.
- Whether the merchant entity meets Notch Pay's Cameroon establishment/verification rules; this requires the merchant's actual corporate details and provider review.
- Whether Decart's data handling and training/retention terms are acceptable for Meno's camera/likeness data and customers' jurisdictions.
- Whether current pricing/fees, operator limits, latency/SLA, live credentials, provider balances and actual payment/refund behavior match a production deployment.

