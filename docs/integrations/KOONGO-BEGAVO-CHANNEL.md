# BEGAVO × Koongo — channel integration specification

Status: partner request submitted to Koongo, ticket #172175538. This is a technical proposal, not confirmation that Koongo has approved or activated a native channel.

## Goal

Let a merchant voluntarily export selected pre-owned vehicle and goods listings from a store connected to Koongo into BEGAVO. The merchant remains the data owner and controls selection, prices, availability and removal. BEGAVO must retain a source URL and display attribution/link to the original listing.

## Proposed first integration: Koongo Custom Channel Layout

Koongo documents custom channel layouts for product feeds in CSV, XML or TXT, including optional multiple-image layouts. The first version therefore does not require a proprietary Koongo API integration: a merchant can create a custom BEGAVO output feed and provide its feed URL to BEGAVO for review.

Official Koongo references:
- Custom Channel Layout Setup: https://help.koongo.com/en/articles/8582799-custom-channel-layout-setup
- Product Feed URL Submission: https://help.koongo.com/en/articles/8582882-product-feed-url-submission

## Required feed fields

| BEGAVO field | Required | Koongo mapping / notes |
|---|---:|---|
| external_id | Yes | Stable unique item ID / SKU from merchant |
| title | Yes | Listing/product title |
| source_url | Yes | Canonical public URL of the original listing |
| image_url | Recommended | Main image, absolute HTTPS URL |
| description | Recommended | Plain-text description |
| price | Recommended | Numeric amount, no currency symbol |
| currency | Recommended | ISO 4217, e.g. SEK, EUR |
| category | Yes | Merchant category; map to BEGAVO vehicle/goods taxonomy |
| availability | Yes | in_stock / out_of_stock / sold / removed |
| country_code | Yes | ISO 3166-1 alpha-2, e.g. SE, DE |
| company_name | Yes | Merchant / seller name |
| location | Recommended | City/region |
| condition | Recommended | new / used / refurbished / unknown |

Use UTF-8. CSV header row is required. Use one row per listing. All URLs must be absolute HTTPS URLs. Do not include private customer data, payment details or personal contact details unless the seller has a lawful basis and explicitly intends to publish them.

## Lifecycle and sync rules

1. Merchant opts in and selects only listings they are authorized to distribute.
2. Merchant submits the Koongo-generated public feed URL to BEGAVO using the company connection form.
3. BEGAVO reviews merchant identity, feed ownership, listing rights, field mapping and sample records before enabling import.
4. Re-fetch the feed on a recurring schedule after approval. Upsert by the stable combination of source system, merchant ID and external ID; do not create duplicates.
5. Update changed title, description, image, price, currency, category, location and availability.
6. If a listing disappears from a complete feed or is marked sold/removed/out_of_stock, apply the agreed lifecycle rule. Prefer unpublishing/marking unavailable over deleting audit history.
7. Keep source attribution and original listing link visible on every imported listing.
8. Log fetch time, feed checksum, imported/updated/removed counts and per-row errors.

## Safety and quality gates

- No scraping of Koongo merchants or third-party marketplaces.
- No import before explicit written permission and manual approval.
- Reject feeds without stable IDs, source URLs, seller identity or clear rights.
- Validate HTTPS, file size, row count, content type and allowed formats.
- Protect against SSRF: block private, loopback, link-local and metadata IP ranges; revalidate redirects and DNS on every fetch.
- Rate-limit fetches and enforce timeouts.
- Sanitize HTML and descriptions; never execute feed content.
- Detect duplicate source URLs and stable IDs.
- Do not interpret an incomplete/failed feed as an instruction to remove all listings.

## Current BEGAVO onboarding route

Merchant connection page: https://begavo.se/anslut-foretag.html

The merchant submits the feed URL, format, company details and explicit rights confirmation. The current public onboarding page describes CSV/XML/JSON feed submission and the existing importer limits. The actual approved importer path and limits must be confirmed against the deployed importer before promising a specific volume or sync interval.

## Acceptance criteria for a native Koongo channel

- BEGAVO appears in Koongo's channel directory as a pre-owned marketplace destination.
- Merchants can filter/select listings and export only opted-in items.
- Koongo supports scheduled feed refresh and sends sold/removed/price/availability changes.
- The integration is available without a BEGAVO channel fee, Koongo setup fee, paid add-on, commission or mandatory upgrade. If any cost is required, do not enable it without explicit approval from BEGAVO.
- Koongo provides a test feed and confirms supported fields, update frequency, image handling and deletion semantics.

## Suggested response to Koongo

BEGAVO can initially accept a merchant-controlled CSV/XML feed URL generated with Koongo Custom Channel Layout. We are asking Koongo to consider a native BEGAVO channel template so merchants can select pre-owned inventory, map the fields above, and keep listings synchronized automatically. We require an opt-in, permission-based flow and a no-cost arrangement for merchants and BEGAVO.
