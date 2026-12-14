# AI moving-footage adapter — Agnes Video 2.5 Flash

Infinity Video Generator's moving-footage adapter calls the Agnes Video 2.5 Flash API directly from the browser.

## Provider details

- API: `https://apihub.agnes-ai.com/v1/videos`
- Model: `agnes-video-2.5-flash` only
- Polling: `https://apihub.agnes-ai.com/agnesapi?video_id={id}&model_name=agnes-video-2.5-flash`
- Output: 720P; aspect ratio 16:9; one clip per scene; 4–12 seconds per clip.
- Exterior scenes (0, 1, 4 and 6) can use up to five uploaded GR GT reference photos in `mode: reference`; engine, drivetrain and chassis scenes remain text-generated technical illustrations.
- The app paces task creation to at most one request per minute for the free-key limit.
- The app does not fall back to `agnes-video-2.5` or any other paid model.

Official documentation:
- https://agnes-ai.com/en/docs/agnes-video-25-flash
- https://platform.agnes-ai.com/
- https://github.com/AgnesAI-Labs/skills/blob/main/agnes-ai-models/SKILL.md

## Zero-spend guardrails

The official Flash documentation currently lists an Angel User Trial Price of $0/second while showing a list price of $0.025/second. It explicitly says the $0 promotion is limited-time and may change.

Before generation:
1. The user must create an Agnes Platform account and obtain their own API key.
2. The user must check the current account pricing and confirm that this exact Flash model is $0/second.
3. The UI blocks generation until the user checks the confirmation box.
4. Only `agnes-video-2.5-flash` is called. No paid-model fallback or credit top-up is implemented.
5. If the provider changes the free price, the user must not proceed. To preserve the zero-spend rule, use a free-only account and do not add paid credits or a payment method.

The key is typed into a password field, held in page memory only, and never written to localStorage, project JSON, GitHub, or logs. It is sent directly to Agnes in the Authorization header. Because this is a browser-based studio, the key is available to the page's JavaScript while the tab is open; use a dedicated key and clear it when finished.

## Request flow

1. Submit `POST /v1/videos` with model `agnes-video-2.5-flash`, `seconds`, `size: 720P`, `aspect_ratio: 16:9`, and one scene prompt. Exterior scenes use `mode: reference` with up to five user-supplied image data URLs; other scenes use `mode: text`.
2. Save the returned `video_id`.
3. Poll with both `video_id` and `model_name=agnes-video-2.5-flash`.
4. Stop on top-level `status=completed` or `status=failed`.
5. Download the completed top-level `url` into a browser Blob.
6. Attach the clip to its scene, and use the HTML video element as the canvas source during final render. If the returned clip includes audio, route it into the render's audio mix.

## Media and render notes

- Generated moving scenes are AI interpretations based on supplied GR GT prototype reference photos, not authentic Toyota prototype footage.
- Reference images are held in page memory only and are never saved to localStorage, the project, or GitHub. The app accepts up to five image files, each no larger than 4 MB.
- Reference conditioning improves vehicle identity but cannot guarantee pixel-perfect fidelity; inspect every generated clip against the source photos.
- Without uploaded references, all exterior footage remains an illustrative GR GT-inspired interpretation and must not be presented as the actual prototype.
- Clips are held in browser memory for the current editing session. Export the finished video before closing or refreshing the tab.
- Any scene text or order change clears generated scene media to prevent footage being attached to the wrong caption.
- Generated footage can be combined with neural narration, the original ambient score, and burned-in scene captions.

## Acceptance tests

- A valid free-only key can submit one 12-second text-to-video scene.
- With one to five reference photos uploaded, exterior scenes submit in reference mode and technical cutaway scenes remain text-only.
- Reference photos and the API key are not persisted to local storage.
- The returned MP4 can be fetched and decoded in Chrome on Android.
- A generated clip is visibly moving when the scene is rendered.
- Scene audio (when present), narration, and music are included in the final MediaRecorder output.
- Editing or reordering scenes invalidates generated clips and resets approval.
- Upload remains locked until the exact final render is explicitly approved.
