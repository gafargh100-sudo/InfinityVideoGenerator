from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]

class IdParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key == "id" and value:
                self.ids.add(value)

html = (ROOT / "index.html").read_text(encoding="utf-8")
js = (ROOT / "app.js").read_text(encoding="utf-8")
project_js = (ROOT / "project.js").read_text(encoding="utf-8")
parser = IdParser()
parser.feed(html)

# Every static DOM lookup in app.js must exist in the page.
lookups = set(re.findall(r'\$\(["\']([^"\']+)["\']\)', js))
missing = sorted(lookups - parser.ids)
assert not missing, f"Missing HTML element IDs: {missing}"

# Guard against regressions in scene and word splitting.
assert 'split(/\\n+/)' in js, "Script lines must split on newline characters."
assert 'split(/\\s+/)' in js, "Text wrapping must split on whitespace."
assert 'MediaRecorder' in js and 'captureStream' in js, "Browser video recording path missing."
assert 'youtube.upload' in js and 'uploadType=resumable' in js, "YouTube upload path missing."

print(f"Smoke checks passed: {len(lookups)} DOM lookups found; parser, renderer and upload hooks present.")

# Production timeline and local project persistence.
assert 'id="timeline"' in html and 'id="saveProjectBtn"' in html, "Production timeline controls missing."
assert 'localStorage.setItem' in project_js and 'localStorage.getItem' in project_js, "Local project save/restore missing."
assert 'getSceneDurations' in project_js and 'getSceneDurations()' in js, "Per-scene duration wiring missing."
assert 'Move scene up' in project_js and 'Move scene down' in project_js, "Scene reorder controls missing."

# Audio studio controls and export mixing.
for control in ["narrationText", "voiceSelect", "speakBtn", "narrationAudio", "generatedMusic"]:
    assert f'id="{control}"' in html, f"Missing audio studio control: {control}"
assert "speechSynthesis" in js and "SpeechSynthesisUtterance" in js, "Device narration preview missing."
assert "createMediaStreamDestination" in js and "narrationAudioFile" in js, "Audio track mixing missing."
assert "Audio preview is not part" not in js, "Unexpected placeholder assertion."

# AI scene visual generation.
for control in ["visualScene", "visualShape", "visualPrompt", "generateVisualBtn", "generateAllVisualsBtn", "visualPreview", "visualStatus"]:
    assert f'id="{control}"' in html, f"Missing AI visual control: {control}"
assert "aihorde.net/api/v2/generate/async" in js, "AI Horde image generation adapter missing."
assert "aihorde.net/api/v2/generate/check/" in js and "aihorde.net/api/v2/generate/status/" in js, "AI image queue polling missing."
assert "generatedImages.set(index, image)" in js, "Generated visuals are not connected to scene rendering."

# Integrated scene editing and audio mix controls.
for control in ["musicVolume", "narrationVolume"]:
    assert f'id="{control}"' in html, f"Missing audio mix control: {control}"
assert 'getSceneTransitions' in project_js and 'sceneTransitions' in project_js, "Scene transition persistence missing."
assert 'setVisualReady' in project_js and 'AI image ready' in project_js, "Visual readiness state missing."
assert 'sceneTransitions[i] || "cut"' in js and 'transition === "fade"' in js, "Scene transition renderer wiring missing."
assert 'musicVolume' in js and 'narrationVolume' in js, "Audio mix levels not wired into render."

# On-device neural narration.
for control in ["neuralVoice", "generateNeuralNarrationBtn", "narrationPreview", "downloadNarration"]:
    assert f'id="{control}"' in html, f"Missing neural narration control: {control}"
assert "kokoro-js@1.2.1" in js and "KokoroTTS.from_pretrained" in js, "On-device neural TTS adapter missing."
assert "rawAudioToWavBlob" in js and "narrationAudioFile = new File" in js, "Generated speech is not connected to the render audio track."

# Explicit creator approval gates YouTube publishing.
for control in ["approvalPanel", "reviewConfirmed", "approveVideoBtn", "approvalStatus"]:
    assert f'id="{control}"' in html, f"Missing creator approval control: {control}"
assert "approvedVideoBlob !== videoBlob" in js, "Upload is not locked to the approved render."
assert "window.confirm(" in js and "approveVideoBtn" in js, "Final upload confirmation/approval action missing."
assert 'approvedVideoBlob = null' in js and 'reviewConfirmed").checked = false' in js, "Edits do not reset approval."
assert 'Publish approved video to YouTube' in html, "Publish button does not communicate approval gate."

# Toyota project research and rights register.
toyota_brief = (ROOT / "docs/projects/toyota-gr-gt-production.md").read_text(encoding="utf-8")
assert "development targets" in toyota_brief.lower(), "Toyota prototype targets must be qualified."
assert "non-commercial" in toyota_brief.lower(), "Toyota asset usage restrictions must be documented."
assert "AI-generated moving footage" in toyota_brief, "Moving-footage acceptance requirement missing."

# Toyota project starter separates spoken narration from on-screen captions.
assert 'value="9:16" selected' in html, "Africa Auto Sense Shorts project should default to vertical."
assert 'id="narrationText" rows="7">Meet the Toyota GR GT:' in html, "Fact-checked Toyota voiceover starter missing."
assert 'id="script" rows="7">2027 TOYOTA GR GT: V8 HYBRID FLAGSHIP' in html, "Toyota scene caption starter missing."
assert 'Toyota Global Newsroom:' in html and 'development targets' in html.lower(), "Toyota source links and development-target disclaimer missing."
assert 'infinity-video-project-v3' in project_js, "Project storage migration missing."

# Instant-first production defaults and optional queue isolation.
assert 'await generateSelectedVisuals(true, false)' in js, "Default full-video build must avoid the AI image queue."
assert 'findCommonsVisual(scene,index)' in js and 'No verified, openly licensed photo of the actual GR GT' in js, "Authentic GR GT image sourcing and no-fake-visual guard missing."
assert 'isAuthenticToyotaAsset' in js and 'licenseUrl' in js and 'Image credit: ' in js, "Authentic visual cache and complete image attribution missing."
assert 'Creating an original local scene graphic — no AI queue.' not in js, "Toyota build must never fall back to a synthetic car placeholder."
assert 'const panX =' in js and 'captionGradient' in js, "Motion-first camera movement and caption treatment missing."
assert 'fileAudioElements.forEach(element => element.play()' in js, "Narration and soundtrack must start with the video recording."
assert 'generateSelectedVisuals(false, true)' in js, "Queued AI image generation must remain an explicit opt-in."

# AI moving footage generation and scene renderer.
for control in ["agnesApiKey", "clearAgnesKeyBtn", "agnesFreePriceConfirmed", "videoScene", "videoDuration", "videoPrompt", "generateMovingSceneBtn", "generateAllMovingScenesBtn", "movingVideoPreview", "movingVideoStatus"]:
    assert f'id="{control}"' in html, f"Missing moving-footage control: {control}"
assert 'model: "agnes-video-2.5-flash"' in js, "Free-only Agnes video model missing."
assert 'id="agnesReferenceImages"' in html and 'id="agnesReferenceStatus"' in html, "Authentic GR GT reference-photo controls missing."
assert 'mode: useCarReference ? "reference" : "text"' in js and 'images: agnesReferenceImages' in js, "Agnes reference-image mode is not wired into video generation."
assert 'agnesReferenceImages' in js and 'localStorage.setItem("agnesReferenceImages"' not in js, "GR GT reference photos must remain session-only."
assert 'https://apihub.agnes-ai.com/v1/videos' in js, "Agnes video create endpoint missing."
assert 'model_name=agnes-video-2.5-flash' in js, "Agnes video polling must include model_name."
assert 'generatedVideos.set(index' in js and 'activeVideoElements.get(index)' in js, "Generated moving clips are not wired into scene rendering."
assert 'videoWidth' in js and 'ctx.drawImage(image' in js, "Video frame drawing path missing."
assert 'setVideoReady' in project_js and 'resetGeneratedMedia' in project_js, "Timeline does not track/invalidate generated moving scenes."
assert 'localStorage.setItem("agnesApiKey"' not in js, "Agnes API key must never be stored in localStorage."
assert "agnes-video-2.5-flash" in (ROOT / "docs/ai-moving-video.md").read_text(encoding="utf-8"), "AI video provider documentation missing."

assert "60000 - (Date.now() - lastAgnesSubmissionAt)" in js, "Free Agnes video request pacing missing."
assert "setSceneDuration" in js and "setSceneDuration" in project_js, "Generated clip length is not applied to its timeline scene."

assert 'id="finalVideoPreview"' in html, "Final video review player missing."
assert 'finalVideoPreview").src = videoUrl' in js, "Rendered video is not shown for creator review."
assert 'finalVideoPreview").removeAttribute("src")' in js, "Final review player is not cleared when export becomes stale."

assert "list price is $0.025/sec" in html, "Agnes Flash list-price warning is missing."
assert "no paid credits or payment method" in html, "Zero-spend account guardrail is missing."
