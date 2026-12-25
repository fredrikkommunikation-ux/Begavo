# BEGAVO Studio music-library admission policy

BEGAVO must not describe a track as free, royalty-free, or commercially safe merely because it can be downloaded or because a creator uploaded it.

## Admission requirements

A track may be marked as a verified BEGAVO library track only after its source and license have been checked and the record contains:

- Canonical HTTPS source URL and the exact license URL/version.
- Identified composer/rightsholder and required attribution text.
- Explicit permission for commercial use.
- Explicit synchronization rights for use with video.
- Explicit redistribution rights covering the resulting exported video.
- Permission for editing/modification where the Studio offers trimming, looping, fades or other edits.
- Verification status and timestamp, plus reviewer/audit reference in the trusted catalog record.

A Creative Commons or other public license is not automatically sufficient: check the exact license terms and any non-commercial, no-derivatives, attribution or share-alike requirements for the intended use.

## User uploads

Personal audio uploads remain a separate source type. They are not represented as BEGAVO-cleared music and remain the uploader's responsibility. The interface should explain this clearly without blocking ordinary personal editing.

## Technical boundary

The browser timeline currently checks the required license metadata before adding a track marked as a BEGAVO library item. This is a user-experience guard, not proof of legal rights and not a security boundary: browser-side project data can be modified. The future catalog ingestion and publishing path must perform verification on a trusted server and must only expose approved catalog records.

## No unverified catalog entries

Do not seed the bank with arbitrary downloads, scraped tracks, or tracks whose license terms are unclear. Until there are verified entries, show the music bank as in development or empty rather than implying a large cleared catalog exists.
