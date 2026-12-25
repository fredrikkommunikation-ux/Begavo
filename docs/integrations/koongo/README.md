# BEGAVO × Koongo — technical hand-off (draft)

Status: integration specification and sample formats only. This branch does NOT publish a live feed endpoint and does NOT change production.

## Goal
Add BEGAVO as a free pre-owned marketplace channel in Koongo. One channel should support both vehicles and used goods, internationally. Koongo confirmed no channel fee and that its free plan has no time limit (per support correspondence, 23 Dec 2026). Supported hand-off format agreed with Koongo: XML or CSV, not JSON.

## Feed direction
This document describes the outbound BEGAVO listing feed that Koongo would read and map into merchant channels. The current repository contains inbound merchant-feed import functions; those are not a public outbound Koongo feed and must not be presented as one.

## Proposed fields
| Field | Required | Meaning |
|---|---:|---|
| id | yes | Stable BEGAVO listing ID; unchanged between updates |
| title | yes | Listing title |
| description | yes | Listing description |
| price | yes | Numeric price, no currency symbol |
| currency | yes | ISO 4217 currency code |
| category | yes | BEGAVO canonical category |
| condition | yes | Used / refurbished / new (where applicable) |
| country | yes | ISO 3166-1 alpha-2 country code |
| language | recommended | BCP 47 language tag for title/description |
| url | yes | Canonical public listing URL |
| image_url | yes | Primary public image URL |
| additional_image_urls | optional | Additional public image URLs |
| city | optional | Listing city/region |
| brand | optional | Brand/manufacturer |
| model | optional | Model |
| year | optional | Model/manufacture year |
| mileage_km | optional | Vehicle mileage in kilometres |
| fuel_type | optional | Vehicle fuel type |
| transmission | optional | Vehicle transmission |
| body_type | optional | Vehicle body type |
| seller_type | optional | Private / business |
| availability | yes | active / sold / removed |
| published_at | yes | ISO 8601 timestamp |
| updated_at | yes | ISO 8601 timestamp |

## Canonical BEGAVO categories
Vehicles: Bilar, MC, Mopeder, Elsparkcyklar, A-traktorer, Husbilar, Husvagnar, Släp.
Used goods: Verktyg, Elektronik, Kläder & skor, Hem & inredning, Fritid & sport, Barn & familj, Övrigt.
The category list should be extended by mapping, not by dropping unrecognised categories.

## Feed behaviour
- Include only publicly visible, active listings for export.
- Keep listing IDs stable across refreshes.
- Use absolute HTTPS URLs for listing and images.
- Use ISO currency and country codes.
- Update changed records on the next feed refresh.
- Mark sold/removed listings as unavailable or omit them according to Koongo's agreed deletion policy.
- Never export private contact details, internal moderation notes, or account credentials.
- No fabricated stock, prices, views, or listings.

## Sample files
See `koongo-sample.csv` and `koongo-sample.xml`. Their row/item is explicitly illustrative, not a real BEGAVO advertisement.

## Items to confirm with Koongo before production
1. Does Koongo expect a product feed URL (pull) or can it ingest a file upload?
2. Preferred XML dialect: Google Merchant RSS/XML, generic XML, or another schema?
3. Required category taxonomy and mapping format.
4. Refresh interval and authentication/IP allowlisting requirements.
5. How should sold/deleted listings be handled: explicit availability field, item removal, or both?
6. Can one channel accept mixed vehicles and general second-hand goods with category-specific optional attributes?

## Production prerequisites
A production feed URL must be implemented against the actual BEGAVO listing data source, protected against abuse, and tested with real published listings. Do not send the sample files as if they were a live feed. No production deployment is made by this documentation change.
