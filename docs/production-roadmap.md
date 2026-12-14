# Infinity Video Generator — Product Roadmap

## Product goal
Turn a topic or brief into a complete, reviewable automotive video: research and script, scene plan, generated/approved visuals, narration, music, captions, edit, render, and optional YouTube publishing.

## Current verified baseline (v0.1)
- Static GitHub Pages frontend.
- User-provided script split into scenes.
- Optional user-uploaded images drawn onto a canvas.
- Optional user-uploaded audio mixed into a MediaRecorder capture.
- WebM export works in the user's Android Chrome test.
- YouTube OAuth/upload code exists but has not been end-to-end tested.
- No AI image/video generation, no narration generation, no music generation, no automatic research, and no unattended scheduler.

## Product principles
1. Never label a placeholder, stock image, or simple pan/zoom as AI-generated video.
2. Never spend money, consume paid credits, or trigger a paid API without explicit approval.
3. Keep providers replaceable behind adapters; do not hardwire the product to one vendor.
4. Keep secrets and long-lived tokens out of GitHub Pages and browser source.
5. Show generation cost/credit requirements before any provider call.
6. Require human review before public publishing.
7. Maintain a working manual workflow while AI capabilities are added.

## Target architecture
- Frontend: brief editor, project timeline, scene cards, asset library, narration/music controls, preview, render and publish.
- Orchestrator API: project jobs, provider routing, progress, retries, cost checks and secure token handling.
- Research/script service: sourced facts and narration script with source notes.
- Scene director: shot list and per-scene prompts, duration, visual reference and continuity notes.
- Visual adapters: AI still-image providers and AI video providers; optional user-owned/reference assets.
- Audio adapters: English voice narration and licensed/original music or sound effects.
- Renderer: deterministic timeline composition, transitions, captions, voice/music mix, output validation.
- Publisher: OAuth-backed YouTube upload with private/unlisted default and explicit publish approval.
- Scheduler: optional daily job only after secure backend authorization and reliable cost controls exist.

## Implementation phases and acceptance tests
### Phase 1 — Production project model and timeline
- Represent a project as scenes plus assets, narration segments, music, captions and output settings.
- Edit/reorder scenes and show which assets are missing.
- Acceptance: project can be saved/restored and every scene has explicit duration and media state.

### Phase 2 — Narration and audio
- Add a provider adapter interface and a no-cost/local capability check.
- Support generated narration, audio preview, timing and mixing with background music.
- Acceptance: exported video contains audible narration and background music at controlled levels; no silent audio track is falsely reported as complete.

### Phase 3 — Visual generation
- Add image-generation and video-generation adapters with capability/cost reporting.
- Separate generated stills with motion effects from actual generated video clips in the UI.
- Acceptance: each scene clearly identifies its media origin; generated media is actually returned by a provider and embedded in the timeline.

### Phase 4 — Integrated editing and export
- Synchronize scene durations, voiceover, captions, music and transitions.
- Validate output playback, duration, audio presence and file integrity.
- Acceptance: complete end-to-end test project exports and plays on Android Chrome.

### Phase 5 — YouTube and automation
- Move OAuth/token custody to a secure backend or use a supported secure authorization design.
- Add resumable upload, upload status, duplicate protection and approval.
- Add scheduled publishing only after reliable backend execution exists.
- Acceptance: private test upload succeeds, video processing is confirmed, and no credentials are exposed in client code.

## First end-to-end acceptance project
"TOYOTA JUST BUILT A MONSTER!" — approximately two minutes, English male narration, background music, a mix of verified Toyota reference imagery and clearly labelled AI-generated illustrative scenes, captions, Africa Auto Sense branding, and a private YouTube test upload.

## Current status
This document is a target plan, not a claim that the listed future features have been implemented.
## Implementation status — 2026-12-14

- Phase 1: project timeline, per-scene duration, reorder, local save/restore, and renderer timing are implemented and deployed.
- Phase 2: device speech preview, on-device Kokoro neural narration generation, recorded narration import, programmatic ambient score, audio mixing, and volume controls are implemented. Neural narration is generated locally and attached to the final render; its model is downloaded on first use (~90 MB), only after the user presses Generate.
- Phase 3: anonymous AI Horde still-image generation is integrated and deployed. It uses volunteer workers and may queue slowly; it does not generate moving video footage.
- Phase 4: scene cut/fade controls, generated visual readiness, audio volume editing, and project persistence for these settings are implemented. Final integrated render/export testing remains in progress.
- Phase 5: YouTube upload flow exists but still requires an end-to-end test. Automated daily publishing remains future work.

## Approval-first publishing workflow

- After a render, the review panel asks the creator to watch the full video and confirm factual accuracy, media rights, captions and sound.
- The creator must explicitly approve the exact rendered Blob before the YouTube upload button can be unlocked.
- Any edit or new render clears that approval.
- Upload requires a second browser confirmation showing the selected visibility.
- The default YouTube visibility remains Private. The creator may change it deliberately after review.
- The application never publishes automatically or treats an assistant-generated draft as user approval.

## AI moving-footage integration — 2026-12-14

- Added a direct Agnes Video 2.5 Flash adapter for 720P 16:9 text-to-video clips, with asynchronous polling, MP4 retrieval, per-scene prompts, and browser-session clip storage.
- The adapter is Flash-only and contains no paid-model fallback. The official docs currently list a temporary $0/second trial price against a $0.025/second list price; the user must confirm their account still shows $0/second before generation. A free Agnes account/API key is required.
- Generated MP4s are wired as moving canvas scene sources and their audio tracks are routed into the export mix where present.
- This is code-integrated but not yet verified end-to-end against a real Agnes key and Android Chrome. The first live generation test is still required.
- AI scenes are illustrative GR GT-inspired visuals, not genuine Toyota prototype footage. Rights-cleared sourced media must be tracked separately.
