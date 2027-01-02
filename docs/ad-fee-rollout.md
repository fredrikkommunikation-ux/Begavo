# BEGAVO – annonsavgifter (förberedelse)

## Status
Payments for listing publication are not enabled. The owner-only admin form edits a Swedish SEK **draft**, not a source of active prices. It stores one new key, `ad_fee_draft_v1`, in the existing RLS-protected admin settings table. The confirmed initial amounts are tools/electronics 10 SEK, mopeds/e-scooters 20 SEK, motorcycles 50 SEK, cars/A-tractors 100 SEK, motorhomes/caravans 0 SEK. Every other listing category starts as not decided (null, distinct from free). No checkout, order, invoice, Stripe API call, public price display, or listing restriction is introduced.

Do not reuse the existing vehicle-question Stripe checkout for ads. No production charge or test checkout was initiated by this change.

## Release gates before accepting real fees
- Owner confirms remaining categories and the final pricing/terms; business registration and Stripe account onboarding are complete. Owner adds and verifies payout bank details directly in Stripe and approves pricing and contractual terms. No bank details, card data, or secret keys are placed in GitHub or browser code.
- Build a dedicated server-side ad-fee order, currency/price validation and unique idempotency key tied to the signed-in user and listing. Keep disabled by default.
- In Stripe test mode, verify successful, cancelled, failed, duplicate and delayed payments, signed webhook verification, mismatched amount/currency, replay prevention, ownership, and refunds. Do not trust a browser redirect as a payment confirmation.
- Enable publication of paid listings only after authoritative payment verification. Existing listings and free listings must remain unaffected.
- Reconcile provider charges, transaction fees, refunds and payouts with the accounting panel. Test export and bookkeeping workflow. WhyDonate and sponsored advertising remain separate.
- Run end-to-end mobile tests and obtain the owner's explicit approval before enabling real payments. Feature flag must have a safe off state.

## Validation
`node --test tests/ad-fee-draft.test.cjs` exercises the agreed pricing, unpriced/free distinction, sanitization, owner checks, storage confirmation and error handling with mocked Supabase. Manual authenticated admin UI and persistence verification remains a release check. Verify no payment path invokes the draft module.
