# BEGAVO Studio implementation status

This branch is private development work and is not wired into the public BEGAVO page.

### Editable timed captions
- Captions can be reopened from the caption list and edited in place: text, start/end time, and screen position.
- Updates are validated and saved to the local project; deleting a caption cancels its active edit state.

### Audio fade controls
- Each personal audio track can now set independent fade-in and fade-out durations in seconds.
- Values are validated, clamped to the track duration, saved with the local project, and applied by the existing audio renderer.
- The licensed-library gate remains unchanged; no unverified music is added.

## Implemented in the browser-first workbench

- Multiple local video clips and still-image scenes.
- Non-destructive timeline ordering, clip splitting, trimming and removal.
- Per-clip playback speed and simple fade-to-black transitions.
- Text overlays with top, centre and bottom placement, timed display, automatic line wrapping and a high-contrast backing plate.
- Browser speech-to-text dictation to enter caption text, with user review before adding it.
- Export timed text overlays as a UTF-8 SubRip (.srt) subtitle file.
- Still-image scenes display correctly in the workbench preview.
- Portrait, landscape and square export layouts.
- Local project and media-asset storage using IndexedDB; removing a timeline clip preserves its source asset so split segments and other drafts are not broken.
- Reopen the most recently saved local draft.
- Debounced automatic local saving after timeline, caption, aspect-ratio and audio-volume changes, with a visible save indicator.
- User-supplied music and voiceover tracks with per-track volume and fade metadata, visible in the workbench and removable without deleting the original media file.
- Preview playback follows the selected clip speed.
- Microphone-recorded voiceover saved as a local audio track after an explicit browser permission prompt.
- Local MediaRecorder rendering to a browser-supported WebM format, including original audio where Web Audio is available.
- Export progress, cancellation and a downloadable rendered result.
- Separate library-track admission checks requiring explicit license metadata.

## AI and provider status

The existing AI assistant creates a director's plan and can analyze supplied video stills. The provider-neutral generation contract and explicit approval/cost gates are in place. No actual text-to-video provider is connected yet. A plan or generation prompt is not a generated video.

Before connecting a generator, evaluate its real cost, license, privacy, output rights, latency, geography and resource requirements. A hosted video generator cannot honestly be promised as unlimited and free. No paid provider may be enabled without explicit owner approval.

## Music rights

The workbench currently accepts personal audio uploads separately from the verified BEGAVO library. No track should be represented as cleared music until its exact source and license have been verified for commercial use, synchronization, redistribution in exported video, and the edits the product permits.

## Release gates still required

1. Run browser-based end-to-end tests on Android Chrome and desktop browsers, including long clips, mixed aspect ratios, audio and cancellation.
2. Add server-side project authorization and trusted catalog/license validation before public use.
3. Connect an approved generation provider adapter and verify actual generated output, or clearly present generation as unavailable.
4. Add optional speech synthesis and automatic transcription of clip audio with a clear consent and review step; current browser speech recognition is for caption dictation, not automatic transcription of the imported video audio.
5. Integrate the workbench into the public Studio UI only after the owner reviews and approves the finished experience.
6. Verify upload, publishing, feed, moderation/reporting, storage limits and privacy controls end to end.

Do not deploy or expose the development workbench merely because the source compiles.
