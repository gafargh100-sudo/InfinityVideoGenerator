# Infinity Video Generator

A free, mobile-first browser studio for Africa Auto Sense. It creates motion-graphics videos from a script, still images and optional audio, then can upload the rendered file to YouTube after the channel owner authorizes it.

**Live studio:** https://gafargh100-sudo.github.io/InfinityVideoGenerator/

## Production workflow

The production dashboard follows a staged sequence inspired by agentic YouTube studios: brief and source review → scene visuals → narration and soundtrack → render → creator review → YouTube upload. It is adapted for this static GitHub Pages application: scene rendering remains in the browser, image assets follow the saved-library → openly licensed source → local fallback policy, and YouTube upload remains behind explicit approval.

This does **not** copy YAAS source code or add its Python/Gemini research agents, automatic fact-checking, trend discovery, Edge TTS, MoviePy/MP4 rendering, or unattended publishing. Research and fact verification are creator-led in this version.

## What it does

- Turns each non-empty script line into a scene.
- Shows a staged production workflow from brief/source review through visuals, audio, local rendering, creator approval and YouTube publishing.
- Supports vertical 9:16, landscape 16:9 and square 1:1 layouts.
- Lets you add your own still images and an optional audio track.
- Adds cinematic zoom and pan motion, scene captions, transitions and Africa Auto Sense branding.
- Uses an instant-first visual pipeline: saved assets → openly licensed Wikimedia Commons images with attribution → original local graphics.
- Mixes generated or imported narration, optional background music and selected AI moving clips into the local render.
- Records the canvas in the browser and exports a WebM video.
- Can upload the latest rendered video to YouTube through the official YouTube Data API after Google OAuth setup.
- Keeps the Google access token in page memory only; it is not written into this repository.

## Important limitations

- The default production path is a **motion-graphics video editor**, not an AI text-to-video generator. It turns still visuals into moving scenes with pan, zoom, captions and transitions. Actual AI-generated footage is optional and only used when deliberately requested.
- Local graphics are illustrative designs, not photorealistic AI images. Wikimedia Commons results must be checked for relevance and licence conditions before publishing.
- You must supply images and audio that you have permission to publish. No Toyota images or music are bundled in the app.
- Export is WebM. The app does not currently convert to MP4.
- Rendering happens on your device. Keep the page open, avoid switching apps during a render, and use a short test first on phones with limited memory.
- YouTube upload is manual and requires your own Google Cloud OAuth configuration. The app cannot publish until the owner connects an authorized YouTube channel.
- There is no automatic daily scheduler, background rendering, thumbnail upload or unattended publishing.
- A successful GitHub Pages deployment confirms the site was deployed; it does not prove that a particular phone can render or that YouTube will accept a particular upload.

## Use the studio

1. Open the live studio in current Chrome.
2. Enter the video title and place one scene or narration beat on each line.
3. Choose the aspect ratio and seconds per scene.
4. Add your own images if you prefer them. Images repeat in order if there are fewer images than scenes.
5. Generate local neural narration or import a voice recording, and optionally add music.
6. Add actual AI moving clips only to selected scenes where they materially improve the story.
7. Select **Build complete video · instant workflow**. It reuses saved images, sources licensed images or creates local graphics, then renders with camera motion, captions and available audio. It does not enter the AI image queue.
8. Watch the finished video, check its facts and media licences, then download the WebM.

## Connect YouTube

1. In Google Cloud Console, create or select a project.
2. Enable **YouTube Data API v3**.
3. Configure the OAuth consent screen for your Google account and testing/publishing status as required by Google.
4. Create an OAuth Client ID with application type **Web application**.
5. Add this exact Authorized JavaScript origin:
   `https://gafargh100-sudo.github.io`
6. Copy the OAuth Client ID into the studio and select **Connect YouTube**.
7. Choose visibility and the Made for Kids declaration accurately, then select **Upload latest video to YouTube**.

Never paste a Google client secret or access token into the app or GitHub. A browser-based OAuth client uses a client ID, not a client secret. If Google rejects the OAuth configuration, check the authorized origin, consent-screen test users and API enablement in Google Cloud.

## Project structure

- `index.html` — studio interface and controls
- `styles.css` — responsive visual design
- `app.js` — canvas renderer, browser recording and YouTube upload
- `.github/workflows/pages.yml` — GitHub Pages deployment

## Privacy and safety

- Selected image and audio files are processed locally in the open browser tab.
- The app does not upload source images or audio to a separate media-generation service.
- When you choose YouTube upload, the rendered video and its metadata are sent to YouTube using the authorization you grant.
- Do not publish copyrighted music, images or footage without the necessary rights.
- Review the finished video, title, description, audience setting and visibility before uploading.

## Current release

Version 0.3.0 — instant-first visuals, local fallback graphics, camera pan/zoom motion, caption overlays, synchronized audio-track start, and optional AI moving footage.

No paid services or AI-generation credits are required to use the local editor. Google API access is subject to Google's own account, quota and policy requirements.
