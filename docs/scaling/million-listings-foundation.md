# BEGAVO listing scale foundation

## Goal
Keep the public marketplace responsive as the number of listings grows, without loading the entire marketplace into each visitor's browser.

## API
The database function `public.begavo_public_ads_page_v2` returns a bounded page (default 24, hard maximum 60) and a `next_cursor`. It combines BEGAVO-owned listings with partner listings only when partner permission is confirmed and the listing is within its active date window.

Supported server-side filters:
- country and category (including the electric-scooter aliases)
- all-term text search
- minimum and maximum price
- place and county
- partner company
- JSON vehicle/specification filters (exact, `__min`, and `__max`)

Pagination is keyset-based using publication timestamp, UUID, and source type. Do not replace it with deep OFFSET pagination.

## Required frontend integration
The current homepage still uses the legacy bulk loader. It must not be switched by simply changing its limit: existing local filtering, sorting, favorites, company selection, saved searches, shared-ad deep links, image likes, and view counts depend on the complete `allAds` array.

The next frontend change must:
1. Read the current filter state and send supported filters to `begavo_public_ads_page_v2`.
2. Append pages using `next_cursor`, with request cancellation or generation IDs so stale filter responses cannot overwrite newer results.
3. Reset the cursor and list when filters or country change.
4. Preserve favorite-only behavior without downloading every user's favorites globally.
5. Fetch engagement data only for visible listing IDs; never load all image likes or views into the browser.
6. Resolve a shared listing by ID through a bounded, permission-checked lookup, even if it is not in the first page.
7. Keep sort modes explicit. The initial API orders newest first; price and oldest sorting require matching server-side cursor order before they can be offered over the full result set.
8. Add a visible “load more” / accessible infinite-scroll control, with a keyboard-operable button as fallback.

## Scale and release gates
A successful small-database smoke test is not proof of million-row capacity. Before claiming million-listing readiness:
- load-test with representative synthetic data at 100k and 1M rows (never publish synthetic listings to production);
- measure p50/p95/p99 latency for country, category, text, price, location, and specification filters;
- inspect `EXPLAIN (ANALYZE, BUFFERS)` under realistic data distribution;
- verify RLS and anonymous access expose only approved public listings;
- verify stable pagination under concurrent inserts, deletions, and expiry;
- verify image delivery uses object storage/CDN and does not inflate listing payloads;
- set database connection, statement timeout, rate, and cache limits based on observed load.

Do not merge the homepage integration until its regression tests pass. Do not describe the marketplace as million-scale proven until the load tests pass.
