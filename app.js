const $ = id => document.getElementById(id);
const canvas = $("stage");
const ctx = canvas.getContext("2d", { alpha: false });

let images = [];
let audioFile = null;
let narrationAudioFile = null;
let speechVoices = [];
let ttsEngine = null;
let ttsLoading = false;
let narrationPreviewUrl = null;
const generatedImages = new Map();
const generatedVisualUrls = [];
const generatedVideos = new Map();
let activeVideoElements = new Map();
let agnesApiKey = "";
let agnesReferenceImages = [];
let lastAgnesSubmissionAt = 0;
let movingVideoBusy = false;
let movingVideoPreviewUrl = null;
let visualBusy = false;
let videoBlob = null;
let approvedVideoBlob = null;
let videoUrl = null;
let accessToken = null;
let tokenClient = null;
let scenes = [];
let rendering = false;

const VISUAL_CACHE_DB = "infinity-visual-library-v1";
const VISUAL_CACHE_STORE = "scene-assets";
const PROJECT_STATE_STORE = "project-state";
let visualCacheDbPromise = null;
function openVisualCache() {
  if (!("indexedDB" in window)) return Promise.resolve(null);
  if (!visualCacheDbPromise) visualCacheDbPromise = new Promise(resolve => {
    const request = indexedDB.open(VISUAL_CACHE_DB, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(VISUAL_CACHE_STORE)) db.createObjectStore(VISUAL_CACHE_STORE, { keyPath: "key" });
      if (!db.objectStoreNames.contains(PROJECT_STATE_STORE)) db.createObjectStore(PROJECT_STATE_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  return visualCacheDbPromise;
}
function visualCacheKey(prompt, shape) {
  return shape + "::" + prompt.trim().replace(/\s+/g, " ");
}
async function readCachedVisual(key) {
  const db = await openVisualCache();
  if (!db) return null;
  return new Promise(resolve => {
    const request = db.transaction(VISUAL_CACHE_STORE, "readonly").objectStore(VISUAL_CACHE_STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}
async function saveCachedVisual(key, blob, model, attribution) {
  const db = await openVisualCache();
  if (!db || !blob) return false;
  return new Promise(resolve => {
    const tx = db.transaction(VISUAL_CACHE_STORE, "readwrite");
    tx.objectStore(VISUAL_CACHE_STORE).put({ key, blob, model: model || "AI Horde", attribution: attribution || null, savedAt: Date.now() });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

async function saveProjectAsset(key, blob, metadata = {}) {
  const db = await openVisualCache();
  if (!db || !blob) return false;
  return new Promise(resolve => {
    const tx = db.transaction(PROJECT_STATE_STORE, "readwrite");
    tx.objectStore(PROJECT_STATE_STORE).put({ key, blob, metadata, savedAt: Date.now() });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}
async function deleteProjectAsset(key) {
  const db = await openVisualCache();
  if (!db) return false;
  return new Promise(resolve => {
    const tx = db.transaction(PROJECT_STATE_STORE, "readwrite");
    tx.objectStore(PROJECT_STATE_STORE).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}
async function readProjectAsset(key) {
  const db = await openVisualCache();
  if (!db) return null;
  return new Promise(resolve => {
    const request = db.transaction(PROJECT_STATE_STORE, "readonly").objectStore(PROJECT_STATE_STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}
async function restoreProjectAssets() {
  for (let i = 0; i < getScenes().length; i++) {
    const savedClip = await readProjectAsset("moving-scene-" + i);
    if (!savedClip || !savedClip.blob) continue;
    const clipUrl = URL.createObjectURL(savedClip.blob);
    const preview = document.createElement("video");
    preview.preload = "metadata";
    preview.playsInline = true;
    preview.src = clipUrl;
    await new Promise(resolve => { preview.onloadedmetadata = resolve; preview.onerror = resolve; });
    if (preview.videoWidth) {
      generatedVideos.set(i, { blob: savedClip.blob, url: clipUrl, duration: preview.duration || savedClip.metadata.duration || 0 });
      if (window.InfinityProject) window.InfinityProject.setVideoReady(i);
    } else URL.revokeObjectURL(clipUrl);
  }
  const audio = await readProjectAsset("background-audio");
  if (audio && audio.blob) audioFile = new File([audio.blob], audio.metadata.name || "saved-background-audio", { type: audio.blob.type });
  const narration = await readProjectAsset("narration-audio");
  if (narration && narration.blob) {
    narrationAudioFile = new File([narration.blob], narration.metadata.name || "saved-narration.wav", { type: narration.blob.type });
    narrationPreviewUrl = URL.createObjectURL(narrationAudioFile);
    $("narrationPreview").src = narrationPreviewUrl;
    $("narrationPreview").classList.remove("hidden");
  }
  const finished = await readProjectAsset("finished-export");
  if (finished && finished.blob && finished.blob.size) {
    videoBlob = finished.blob;
    videoUrl = URL.createObjectURL(videoBlob);
    const exportName = ($("title").value || "infinity-video").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".webm";
    await saveProjectAsset("finished-export", videoBlob, { filename: exportName, title: $("title").value });
    $("download").href = videoUrl;
    $("download").download = finished.metadata.filename || "infinity-video.webm";
    $("download").classList.remove("hidden");
    $("finalVideoPreview").src = videoUrl;
    $("finalVideoPreview").classList.remove("hidden");
    approvedVideoBlob = null;
    $("uploadBtn").disabled = true;
    $("reviewConfirmed").checked = false;
    $("approveVideoBtn").disabled = false;
    $("approvalStatus").textContent = "Saved export restored. Watch it again and re-approve before publishing.";
    $("renderStatus").textContent = "Saved finished export restored · " + (videoBlob.size / 1048576).toFixed(1) + " MB. Review is required again.";
  }
}

async function restoreCachedVisuals() {
  const current = getScenes();
  let restored = 0;
  for (let i = 0; i < current.length; i++) {
    const prompt = makeVisualPrompt(current[i], i);
    const shape = $("visualShape").value;
    const cached = await readCachedVisual(visualCacheKey(prompt, shape));
    if (!cached || !cached.blob) continue;
    const url = URL.createObjectURL(cached.blob);
    const image = new Image();
    await new Promise(resolve => {
      image.onload = resolve;
      image.onerror = resolve;
      image.src = url;
    });
    if (image.naturalWidth) {
      generatedImages.set(i, image);
      generatedVisualUrls.push(url);
      if (cached.attribution && $("visualCredit")) $("visualCredit").textContent = "Saved source: " + cached.attribution.title + " · " + cached.attribution.artist + " · " + cached.attribution.license + ". Source page: " + cached.attribution.source;
      if (window.InfinityProject) window.InfinityProject.setVisualReady(i);
      restored++;
    } else URL.revokeObjectURL(url);
  }
  if (restored) {
    scenes = getScenes();
    drawScene(0);
    $("visualStatus").textContent = restored + " saved scene visual(s) restored from this device. Only missing or changed visuals need the free queue.";
  }
}

function getScenes() {
  return $("script").value.split(/\n+/).map(s => s.trim()).filter(Boolean);
}

function dimensions() {
  const format = $("format").value;
  if (format === "16:9") return [1280, 720];
  if (format === "1:1") return [900, 900];
  return [720, 1280];
}

function clearExport() {
  deleteProjectAsset("finished-export").catch(() => {});
  videoBlob = null;
  approvedVideoBlob = null;
  $("uploadBtn").disabled = true;
  if ($("reviewConfirmed")) $("reviewConfirmed").checked = false;
  if ($("approveVideoBtn")) $("approveVideoBtn").disabled = true;
  if ($("approvalStatus")) $("approvalStatus").textContent = "Project changed or export cleared. Render again and review the new version.";
  $("download").classList.add("hidden");
  $("finalVideoPreview").pause();
  $("finalVideoPreview").removeAttribute("src");
  $("finalVideoPreview").classList.add("hidden");
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = null;
}

function setCanvas() {
  const [w, h] = dimensions();
  canvas.width = w;
  canvas.height = h;
  drawScene(0, 0);
}

function wrapText(text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawScene(index, progress = 0, transition = "cut") {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = "#07152b";
  ctx.fillRect(0, 0, w, h);

  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#102f57");
  gradient.addColorStop(1, "#050d1b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(117,174,239,.18)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(w * .82, h * .18, Math.min(w, h) * (.12 + i * .08), 0, Math.PI * 2);
    ctx.stroke();
  }

  const movingClip = activeVideoElements.get(index);
  const image = movingClip || generatedImages.get(index) || (images.length ? images[index % images.length] : null);
  if (image) {
    const imageWidth = movingClip ? movingClip.videoWidth : image.width;
    const imageHeight = movingClip ? movingClip.videoHeight : image.height;
    if (imageWidth && imageHeight) {
      const boxY = h * .10, boxH = h * .56;
      const scale = Math.max(w / imageWidth, boxH / imageHeight) * (1.035 + progress * .105);
      const iw = imageWidth * scale, ih = imageHeight * scale;
      const direction = index % 4;
      const travel = (progress - .5) * Math.min(w, h) * .055;
      const panX = direction === 0 ? -travel : direction === 1 ? travel : direction === 2 ? travel * .35 : -travel * .35;
      const panY = direction === 2 ? -travel : direction === 3 ? travel : 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, boxY, w, boxH);
      ctx.clip();
      ctx.drawImage(image, (w - iw) / 2 + panX, boxY + (boxH - ih) / 2 + panY, iw, ih);
      ctx.restore();
    }
  }

  const text = scenes[index] || "Create your next story with Infinity Video Generator.";
  const fontSize = Math.round(Math.min(w, h) * .060);
  ctx.textAlign = "left";
  ctx.fillStyle = "#f4f7fc";
  ctx.font = "800 " + fontSize + "px Manrope, Arial";
  const lines = wrapText(text, w * .82).slice(0, 5);
  const lineHeight = fontSize * 1.25;
  const startY = image ? h * .75 : h * .40;
  const captionTop = startY - fontSize * .9;
  const captionBottom = startY + Math.max(0, lines.length - 1) * lineHeight + fontSize * .45;
  const captionGradient = ctx.createLinearGradient(0, captionTop, 0, captionBottom + fontSize * .35);
  captionGradient.addColorStop(0, "rgba(3,9,20,0)");
  captionGradient.addColorStop(.18, "rgba(3,9,20,.72)");
  captionGradient.addColorStop(1, "rgba(3,9,20,.86)");
  ctx.fillStyle = captionGradient;
  ctx.fillRect(0, captionTop, w, captionBottom - captionTop + fontSize * .7);
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = fontSize * .18;
  lines.forEach((line, i) => ctx.fillText(line, w * .09, startY + i * lineHeight));
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#f1c76b";
  ctx.fillRect(w * .09, h * .91, w * .16, 5);
  ctx.fillStyle = "#a8c2e4";
  ctx.font = "500 " + Math.round(fontSize * .25) + "px monospace";
  ctx.fillText("AFRICA AUTO SENSE  •  INFINITY", w * .09, h * .95);
  ctx.textAlign = "right";
  ctx.fillText(String(index + 1).padStart(2, "0") + " / " + Math.max(1, scenes.length), w * .91, h * .95);
  ctx.textAlign = "left";
  if (transition === "fade") {
    const fade = Math.max(0, 1 - Math.min(1, progress * 6, (1 - progress) * 6));
    if (fade > 0) {
      ctx.fillStyle = "rgba(0,0,0," + fade + ")";
      ctx.fillRect(0, 0, w, h);
    }
  }
}

function updateCount() {
  $("sceneCount").textContent = scenes.length + " scene" + (scenes.length === 1 ? "" : "s");
}

function markProjectChanged() {
  clearExport();
  if (!rendering) $("renderStatus").textContent = "Project changed. Preview and render again before uploading.";
}

$("images").addEventListener("change", async event => {
  markProjectChanged();
  const files = [...event.target.files];
  try {
    images = await Promise.all(files.map(file => new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => resolve(image);
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read " + file.name)); };
      image.src = url;
    })));
    $("renderStatus").textContent = images.length + " image(s) loaded in this browser.";
    scenes = getScenes();
    drawScene(0);
  } catch (error) {
    images = [];
    $("renderStatus").textContent = "Image error: " + error.message;
  }
});

$("audio").addEventListener("change", event => {
  audioFile = event.target.files[0] || null;
  if (audioFile) saveProjectAsset("background-audio", audioFile, { name: audioFile.name }).catch(() => {});
  markProjectChanged();
  $("renderStatus").textContent = audioFile ? "Background audio selected: " + audioFile.name : "Background audio removed.";
});

$("narrationAudio").addEventListener("change", event => {
  narrationAudioFile = event.target.files[0] || null;
  if (narrationAudioFile) saveProjectAsset("narration-audio", narrationAudioFile, { name: narrationAudioFile.name }).catch(() => {});
  markProjectChanged();
  if (narrationPreviewUrl) URL.revokeObjectURL(narrationPreviewUrl);
  narrationPreviewUrl = narrationAudioFile ? URL.createObjectURL(narrationAudioFile) : null;
  if (narrationPreviewUrl) {
    $("narrationPreview").src = narrationPreviewUrl;
    $("narrationPreview").classList.remove("hidden");
    $("downloadNarration").classList.add("hidden");
  } else {
    $("narrationPreview").removeAttribute("src");
    $("narrationPreview").classList.add("hidden");
  }
  $("audioStatus").textContent = narrationAudioFile ? "Narration track selected: " + (narrationAudioFile.name || "generated narration") : "Narration track removed.";
});

function loadSpeechVoices() {
  if (!("speechSynthesis" in window)) {
    $("voiceSelect").innerHTML = '<option value="">Speech preview unavailable in this browser</option>';
    $("speakBtn").disabled = true;
    $("audioStatus").textContent = "This browser does not provide speech synthesis. You can still add a recorded narration track.";
    return;
  }
  speechVoices = speechSynthesis.getVoices().filter(voice => /^en(-|$)/i.test(voice.lang));
  const select = $("voiceSelect");
  select.replaceChildren();
  if (!speechVoices.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No English device voices found";
    select.append(option);
    return;
  }
  speechVoices.forEach((voice, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = voice.name + " · " + voice.lang;
    select.append(option);
  });
  const maleLike = /male|daniel|david|mark|alex|guy|fred|james|tom|aaron|george/i;
  const preferred = speechVoices.findIndex(voice => maleLike.test(voice.name));
  if (preferred >= 0) select.value = String(preferred);
  $("audioStatus").textContent = speechVoices.length + " English device voice(s) available for narration preview.";
}
if ("speechSynthesis" in window) {
  loadSpeechVoices();
  speechSynthesis.onvoiceschanged = loadSpeechVoices;
}

$("speakBtn").addEventListener("click", () => {
  const text = $("narrationText").value.trim();
  if (!text || !("speechSynthesis" in window)) {
    $("audioStatus").textContent = "Add narration text and use a browser with speech synthesis.";
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const selected = speechVoices[Number($("voiceSelect").value)];
  if (selected) utterance.voice = selected;
  utterance.rate = Number($("voiceRate").value) || 0.95;
  utterance.onstart = () => { $("audioStatus").textContent = "Playing device voice preview. This preview is not part of the exported video."; };
  utterance.onend = () => { $("audioStatus").textContent = "Narration preview finished."; };
  utterance.onerror = event => { $("audioStatus").textContent = "Voice preview error: " + event.error; };
  speechSynthesis.speak(utterance);
});
$("stopSpeakBtn").addEventListener("click", () => {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  $("audioStatus").textContent = "Voice preview stopped.";
});

function rawAudioToWavBlob(rawAudio) {
  const samples = rawAudio.audio || rawAudio.data;
  const sampleRate = rawAudio.sampling_rate || rawAudio.sample_rate || 24000;
  if (!samples || !samples.length) throw new Error("The speech model returned no audio samples.");
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const writeText = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  writeText(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); writeText(8, "WAVE");
  writeText(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  writeText(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

$("generateNeuralNarrationBtn").addEventListener("click", async () => {
  const text = $("narrationText").value.trim();
  if (!text) {
    $("audioStatus").textContent = "Add narration text before generating speech.";
    return;
  }
  if (text.length > 3000) {
    $("audioStatus").textContent = "For this first on-device release, keep narration under 3,000 characters.";
    return;
  }
  if (ttsLoading) return;
  ttsLoading = true;
  $("generateNeuralNarrationBtn").disabled = true;
  try {
    if (!ttsEngine) {
      $("audioStatus").textContent = "Loading the on-device Kokoro voice model. First use downloads about 90 MB; keep this page open…";
      const module = await import("https://esm.sh/kokoro-js@1.2.1");
      ttsEngine = await module.KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
        dtype: "q8",
        device: "wasm"
      });
    }
    $("audioStatus").textContent = "Generating neural narration on this device…";
    const generated = await ttsEngine.generate(text, {
      voice: $("neuralVoice").value || "am_michael",
      speed: Number($("voiceRate").value) || 0.95
    });
    const blob = typeof generated.toBlob === "function" ? await generated.toBlob() : rawAudioToWavBlob(generated);
    narrationAudioFile = new File([blob], "infinity-narration.wav", { type: "audio/wav" });
    await saveProjectAsset("narration-audio", narrationAudioFile, { name: narrationAudioFile.name });
    if (narrationPreviewUrl) URL.revokeObjectURL(narrationPreviewUrl);
    narrationPreviewUrl = URL.createObjectURL(narrationAudioFile);
    $("narrationPreview").src = narrationPreviewUrl;
    $("narrationPreview").classList.remove("hidden");
    $("downloadNarration").href = narrationPreviewUrl;
    $("downloadNarration").classList.remove("hidden");
    markProjectChanged();
    $("audioStatus").textContent = "Neural narration generated locally · " + (blob.size / 1048576).toFixed(1) + " MB WAV. It is now attached to the video render.";
  } catch (error) {
    ttsEngine = null;
    $("audioStatus").textContent = "Neural narration could not be generated: " + error.message + ". You can still use device voice preview or import a narration recording.";
  } finally {
    ttsLoading = false;
    $("generateNeuralNarrationBtn").disabled = false;
  }
});

function makeVisualPrompt(scene, index = 0) {
  const title = $("title").value.toLowerCase();
  if (!title.includes("toyota")) {
    return "Cinematic photorealistic automotive editorial image illustrating: " + scene + ". Premium campaign photography, believable engineering details, dramatic natural lighting, realistic materials, crisp composition, no text, no watermark.";
  }
  const car = "The same fictional graphite-silver GR GT-inspired prototype sports coupe in every exterior image: long low bonnet, cab-rear proportions, low roof, wide muscular fenders, deep front air intakes, sculpted aerodynamic sides, broad rear haunches, premium restrained design, dark graphite metallic paint, black wheels. Do not add Toyota badges or logos; this is an illustrative AI concept, not documentary photography of the real prototype. ";
  const shots = [
    "A dramatic front three-quarter hero reveal of the coupe emerging from a dark motorsport design studio, low camera, a narrow strip of cool light tracing the bonnet and front fender, cinematic negative space.",
    "A clean side-profile and front-three-quarter automotive design study of the same coupe on a dark studio turntable, showing its long bonnet, low roof and wide stance, premium controlled reflections.",
    "A photorealistic technical visualization of a four-litre twin-turbo V8 engine on a dark engineering workbench, visible turbochargers, intake plumbing and precision machined metal, dramatic macro lighting; no car body in frame.",
    "A technical CGI visualization of a rear transaxle assembly with an integrated electric motor and eight-speed gearbox, exposed gears and machined alloy housings, clean engineering studio, clearly illustrative.",
    "The same graphite-silver prototype coupe accelerating on a closed proving-ground race circuit, low tracking camera near the front wheel, motion blur in the background only, safe controlled test environment, no public road.",
    "A beautifully lit all-aluminium vehicle spaceframe and suspension mounting structure in a modern engineering laboratory, realistic brushed metal, precise joints and structural detail, no unsupported carbon-fibre claims.",
    "The same graphite-silver prototype coupe parked at the edge of a race circuit at golden hour, front three-quarter hero composition, dramatic sky, subtle track atmosphere, premium final reveal."
  ];
  return car + (shots[index] || ("A cinematic automotive editorial image illustrating: " + scene)) + " Photorealistic premium automotive photography, physically plausible proportions and materials, crisp detail, cinematic but believable lighting, no text, no watermark, no people, no extra wheels.";
}

function populateVisualScenes() {
  const scenesNow = getScenes();
  const select = $("visualScene");
  const previous = Number(select.value);
  select.replaceChildren();
  scenesNow.forEach((scene, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = "Scene " + (index + 1) + " — " + scene.slice(0, 48);
    select.append(option);
  });
  const chosen = Math.min(Number.isFinite(previous) ? previous : 0, Math.max(0, scenesNow.length - 1));
  select.value = String(chosen);
  $("visualPrompt").value = scenesNow.length ? makeVisualPrompt(scenesNow[chosen], chosen) : "";
  populateMovingScenes();
}
$("visualScene").addEventListener("change", () => {
  const sceneIndex = Number($("visualScene").value);
  const scene = getScenes()[sceneIndex];
  $("visualPrompt").value = scene ? makeVisualPrompt(scene, sceneIndex) : "";
  const existing = generatedImages.get(sceneIndex);
  if (existing) {
    $("visualPreview").src = existing.src;
    $("visualPreviewWrap").classList.remove("hidden");
  } else {
    $("visualPreviewWrap").classList.add("hidden");
  }
});
$("script").addEventListener("input", populateVisualScenes);
if (!$("narrationText").value.trim()) $("narrationText").value = getScenes().join(" ");
restoreCachedVisuals().catch(() => {});

async function generateVisualFromHorde(index, customPrompt) {
  const prompt = (customPrompt || makeVisualPrompt(getScenes()[index] || "", index)).trim();
  const shape = $("visualShape").value;
  const cacheKey = visualCacheKey(prompt, shape);
  if (generatedImages.has(index)) {
    $("visualStatus").textContent = "Scene " + (index + 1) + " already has a visual. Reusing it — no queue needed.";
    return;
  }
  const cached = await readCachedVisual(cacheKey);
  if (cached && cached.blob) {
    const cachedUrl = URL.createObjectURL(cached.blob);
    const cachedImage = new Image();
    await new Promise((resolve, reject) => { cachedImage.onload = resolve; cachedImage.onerror = reject; cachedImage.src = cachedUrl; });
    generatedImages.set(index, cachedImage);
    generatedVisualUrls.push(cachedUrl);
    if (window.InfinityProject) window.InfinityProject.setVisualReady(index);
    clearExport();
    drawScene(index);
    if (Number($("visualScene").value) === index) {
      $("visualPreview").src = cachedUrl;
      $("visualPreviewWrap").classList.remove("hidden");
    }
    $("visualStatus").textContent = "Scene " + (index + 1) + " restored from your saved visual library. No queue used.";
    return;
  }
  if (!prompt) throw new Error("Write a visual prompt first.");
  const dimensions = shape === "landscape" ? { width: 512, height: 320 } :
    shape === "square" ? { width: 384, height: 384 } : { width: 320, height: 512 };
  $("visualStatus").textContent = "Submitting scene " + (index + 1) + " to the free community image queue…";
  const response = await fetch("https://aihorde.net/api/v2/generate/async", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": "0000000000",
      "Client-Agent": "InfinityVideoGenerator:0.2.0:community"
    },
    body: JSON.stringify({
      prompt,
      params: { ...dimensions, steps: 6, n: 1, cfg_scale: 5, sampler_name: "k_euler_a" },
      nsfw: false,
      censor_nsfw: true,
      models: ["Flux.1-Schnell fp8 (Compact)"],
      r2: true
    })
  });
  const submitted = await response.json().catch(() => ({}));
  if (!response.ok || !submitted.id) {
    throw new Error(submitted.message || submitted.error || "AI Horde rejected the request (" + response.status + ").");
  }

  const requestId = submitted.id;
  const started = Date.now();
  let check = null;
  while (Date.now() - started < 20 * 60 * 1000) {
    await new Promise(resolve => setTimeout(resolve, 4000));
    const statusResponse = await fetch("https://aihorde.net/api/v2/generate/check/" + encodeURIComponent(requestId));
    check = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok) throw new Error(check.message || "Could not check image queue (" + statusResponse.status + ").");
    if (check.faulted) throw new Error(check.message || "The community worker could not complete this image.");
    if (check.done) break;
    const queue = Number(check.queue_position);
    const wait = Number(check.wait_time);
    $("visualStatus").textContent = "Scene " + (index + 1) + " is waiting for a volunteer GPU · queue position " + (Number.isFinite(queue) ? queue : "unknown") + " · estimated wait " + (Number.isFinite(wait) ? Math.ceil(wait / 60) + " min" : "unknown") + ".";
  }
  if (!check || !check.done) throw new Error("This image remained in the community queue for 20 minutes. Try again later.");

  const resultResponse = await fetch("https://aihorde.net/api/v2/generate/status/" + encodeURIComponent(requestId));
  const result = await resultResponse.json().catch(() => ({}));
  if (!resultResponse.ok || !result.generations || !result.generations.length) {
    throw new Error(result.message || "The image job finished without returning an image.");
  }
  const imageUrl = result.generations[0].img;
  if (typeof imageUrl !== "string" || !imageUrl) throw new Error("The image service returned an invalid image.");
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("The generated image could not be loaded into the editor."));
    image.src = imageUrl.startsWith("data:") ? imageUrl : imageUrl.startsWith("http") ? imageUrl : "data:image/png;base64," + imageUrl;
  });
  generatedImages.set(index, image);
  if (window.InfinityProject) window.InfinityProject.setVisualReady(index);
  try {
    const assetResponse = await fetch(imageUrl);
    if (assetResponse.ok) await saveCachedVisual(cacheKey, await assetResponse.blob(), result.generations[0].model);
  } catch (_) {
    $("visualStatus").textContent = "Scene generated. This browser could not save a reusable local copy, so keep this tab open to reuse it.";
  }
  scenes = getScenes();
  clearExport();
  drawScene(index);
  if (Number($("visualScene").value) === index) {
    $("visualPreview").src = image.src;
    $("visualPreviewWrap").classList.remove("hidden");
  }
  $("visualStatus").textContent = "AI visual generated for scene " + (index + 1) + " · " + (result.generations[0].model || "community model") + ". It is ready for the video renderer.";
}

onst $ = id => document.getElementById(id);
const canvas = $("stage");
const ctx = canvas.getContext("2d", { alpha: false });

let images = [];
let audioFile = null;
let narrationAudioFile = null;
let speechVoices = [];
let ttsEngine = null;
let ttsLoading = false;
let narrationPreviewUrl = null;
const generatedImages = new Map();
const generatedVisualUrls = [];
const generatedVideos = new Map();
let activeVideoElements = new Map();
let agnesApiKey = "";
let agnesReferenceImages = [];
let lastAgnesSubmissionAt = 0;
let movingVideoBusy = false;
let movingVideoPreviewUrl = null;
let visualBusy = false;
let videoBlob = null;
let approvedVideoBlob = null;
let videoUrl = null;
let accessToken = null;
let tokenClient = null;
let scenes = [];
let rendering = false;

const VISUAL_CACHE_DB = "infinity-visual-library-v1";
const VISUAL_CACHE_STORE = "scene-assets";
let visualCacheDbPromise = null;
function openVisualCache() {
  if (!("indexedDB" in window)) return Promise.resolve(null);
  if (!visualCacheDbPromise) visualCacheDbPromise = new Promise(resolve => {
    const request = indexedDB.open(VISUAL_CACHE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(VISUAL_CACHE_STORE)) db.createObjectStore(VISUAL_CACHE_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  return visualCacheDbPromise;
}
function visualCacheKey(prompt, shape) {
  return shape + "::" + prompt.trim().replace(/\s+/g, " ");
}
async function readCachedVisual(key) {
  const db = await openVisualCache();
  if (!db) return null;
  return new Promise(resolve => {
    const request = db.transaction(VISUAL_CACHE_STORE, "readonly").objectStore(VISUAL_CACHE_STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}
async function saveCachedVisual(key, blob, model) {
  const db = await openVisualCache();
  if (!db || !blob) return false;
  return new Promise(resolve => {
    const tx = db.transaction(VISUAL_CACHE_STORE, "readwrite");
    tx.objectStore(VISUAL_CACHE_STORE).put({ key, blob, model: model || "AI Horde", savedAt: Date.now() });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}
async function restoreCachedVisuals() {
  const current = getScenes();
  let restored = 0;
  for (let i = 0; i < current.length; i++) {
    const prompt = makeVisualPrompt(current[i], i);
    const shape = $("visualShape").value;
    const cached = await readCachedVisual(visualCacheKey(prompt, shape));
    if (!cached || !cached.blob) continue;
    const url = URL.createObjectURL(cached.blob);
    const image = new Image();
    await new Promise(resolve => {
      image.onload = resolve;
      image.onerror = resolve;
      image.src = url;
    });
    if (image.naturalWidth) {
      generatedImages.set(i, image);
      generatedVisualUrls.push(url);
      if (window.InfinityProject) window.InfinityProject.setVisualReady(i);
      restored++;
    } else URL.revokeObjectURL(url);
  }
  if (restored) {
    scenes = getScenes();
    drawScene(0);
    $("visualStatus").textContent = restored + " saved scene visual(s) restored from this device. Only missing or changed visuals need the free queue.";
  }
}

function getScenes() {
  return $("script").value.split(/\n+/).map(s => s.trim()).filter(Boolean);
}

function dimensions() {
  const format = $("format").value;
  if (format === "16:9") return [1280, 720];
  if (format === "1:1") return [900, 900];
  return [720, 1280];
}

function clearExport() {
  videoBlob = null;
  approvedVideoBlob = null;
  $("uploadBtn").disabled = true;
  if ($("reviewConfirmed")) $("reviewConfirmed").checked = false;
  if ($("approveVideoBtn")) $("approveVideoBtn").disabled = true;
  if ($("approvalStatus")) $("approvalStatus").textContent = "Project changed or export cleared. Render again and review the new version.";
  $("download").classList.add("hidden");
  $("finalVideoPreview").pause();
  $("finalVideoPreview").removeAttribute("src");
  $("finalVideoPreview").classList.add("hidden");
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = null;
}

function setCanvas() {
  const [w, h] = dimensions();
  canvas.width = w;
  canvas.height = h;
  drawScene(0, 0);
}

function wrapText(text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawScene(index, progress = 0, transition = "cut") {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = "#07152b";
  ctx.fillRect(0, 0, w, h);

  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#102f57");
  gradient.addColorStop(1, "#050d1b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(117,174,239,.18)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(w * .82, h * .18, Math.min(w, h) * (.12 + i * .08), 0, Math.PI * 2);
    ctx.stroke();
  }

  const movingClip = activeVideoElements.get(index);
  const image = movingClip || generatedImages.get(index) || (images.length ? images[index % images.length] : null);
  if (image) {
    const imageWidth = movingClip ? movingClip.videoWidth : image.width;
    const imageHeight = movingClip ? movingClip.videoHeight : image.height;
    if (imageWidth && imageHeight) {
      const boxY = h * .10, boxH = h * .56;
      const scale = Math.max(w / imageWidth, boxH / imageHeight) * (1 + progress * .08);
      const iw = imageWidth * scale, ih = imageHeight * scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, boxY, w, boxH);
      ctx.clip();
      ctx.drawImage(image, (w - iw) / 2, boxY + (boxH - ih) / 2, iw, ih);
      ctx.restore();
    }
  }

  const text = scenes[index] || "Create your next story with Infinity Video Generator.";
  const fontSize = Math.round(Math.min(w, h) * .060);
  ctx.textAlign = "left";
  ctx.fillStyle = "#f4f7fc";
  ctx.font = "800 " + fontSize + "px Manrope, Arial";
  const lines = wrapText(text, w * .82).slice(0, 5);
  const lineHeight = fontSize * 1.25;
  const startY = image ? h * .75 : h * .40;
  lines.forEach((line, i) => ctx.fillText(line, w * .09, startY + i * lineHeight));

  ctx.fillStyle = "#f1c76b";
  ctx.fillRect(w * .09, h * .91, w * .16, 5);
  ctx.fillStyle = "#a8c2e4";
  ctx.font = "500 " + Math.round(fontSize * .25) + "px monospace";
  ctx.fillText("AFRICA AUTO SENSE  •  INFINITY", w * .09, h * .95);
  ctx.textAlign = "right";
  ctx.fillText(String(index + 1).padStart(2, "0") + " / " + Math.max(1, scenes.length), w * .91, h * .95);
  ctx.textAlign = "left";
  if (transition === "fade") {
    const fade = Math.max(0, 1 - Math.min(1, progress * 6, (1 - progress) * 6));
    if (fade > 0) {
      ctx.fillStyle = "rgba(0,0,0," + fade + ")";
      ctx.fillRect(0, 0, w, h);
    }
  }
}

function updateCount() {
  $("sceneCount").textContent = scenes.length + " scene" + (scenes.length === 1 ? "" : "s");
}

function markProjectChanged() {
  clearExport();
  if (!rendering) $("renderStatus").textContent = "Project changed. Preview and render again before uploading.";
}

$("images").addEventListener("change", async event => {
  markProjectChanged();
  const files = [...event.target.files];
  try {
    images = await Promise.all(files.map(file => new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => resolve(image);
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read " + file.name)); };
      image.src = url;
    })));
    $("renderStatus").textContent = images.length + " image(s) loaded in this browser.";
    scenes = getScenes();
    drawScene(0);
  } catch (error) {
    images = [];
    $("renderStatus").textContent = "Image error: " + error.message;
  }
});

$("audio").addEventListener("change", event => {
  audioFile = event.target.files[0] || null;
  markProjectChanged();
  $("renderStatus").textContent = audioFile ? "Background audio selected: " + audioFile.name : "Background audio removed.";
});

$("narrationAudio").addEventListener("change", event => {
  narrationAudioFile = event.target.files[0] || null;
  markProjectChanged();
  if (narrationPreviewUrl) URL.revokeObjectURL(narrationPreviewUrl);
  narrationPreviewUrl = narrationAudioFile ? URL.createObjectURL(narrationAudioFile) : null;
  if (narrationPreviewUrl) {
    $("narrationPreview").src = narrationPreviewUrl;
    $("narrationPreview").classList.remove("hidden");
    $("downloadNarration").classList.add("hidden");
  } else {
    $("narrationPreview").removeAttribute("src");
    $("narrationPreview").classList.add("hidden");
  }
  $("audioStatus").textContent = narrationAudioFile ? "Narration track selected: " + (narrationAudioFile.name || "generated narration") : "Narration track removed.";
});

function loadSpeechVoices() {
  if (!("speechSynthesis" in window)) {
    $("voiceSelect").innerHTML = '<option value="">Speech preview unavailable in this browser</option>';
    $("speakBtn").disabled = true;
    $("audioStatus").textContent = "This browser does not provide speech synthesis. You can still add a recorded narration track.";
    return;
  }
  speechVoices = speechSynthesis.getVoices().filter(voice => /^en(-|$)/i.test(voice.lang));
  const select = $("voiceSelect");
  select.replaceChildren();
  if (!speechVoices.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No English device voices found";
    select.append(option);
    return;
  }
  speechVoices.forEach((voice, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = voice.name + " · " + voice.lang;
    select.append(option);
  });
  const maleLike = /male|daniel|david|mark|alex|guy|fred|james|tom|aaron|george/i;
  const preferred = speechVoices.findIndex(voice => maleLike.test(voice.name));
  if (preferred >= 0) select.value = String(preferred);
  $("audioStatus").textContent = speechVoices.length + " English device voice(s) available for narration preview.";
}
if ("speechSynthesis" in window) {
  loadSpeechVoices();
  speechSynthesis.onvoiceschanged = loadSpeechVoices;
}

$("speakBtn").addEventListener("click", () => {
  const text = $("narrationText").value.trim();
  if (!text || !("speechSynthesis" in window)) {
    $("audioStatus").textContent = "Add narration text and use a browser with speech synthesis.";
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const selected = speechVoices[Number($("voiceSelect").value)];
  if (selected) utterance.voice = selected;
  utterance.rate = Number($("voiceRate").value) || 0.95;
  utterance.onstart = () => { $("audioStatus").textContent = "Playing device voice preview. This preview is not part of the exported video."; };
  utterance.onend = () => { $("audioStatus").textContent = "Narration preview finished."; };
  utterance.onerror = event => { $("audioStatus").textContent = "Voice preview error: " + event.error; };
  speechSynthesis.speak(utterance);
});
$("stopSpeakBtn").addEventListener("click", () => {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  $("audioStatus").textContent = "Voice preview stopped.";
});

function rawAudioToWavBlob(rawAudio) {
  const samples = rawAudio.audio || rawAudio.data;
  const sampleRate = rawAudio.sampling_rate || rawAudio.sample_rate || 24000;
  if (!samples || !samples.length) throw new Error("The speech model returned no audio samples.");
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const writeText = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  writeText(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); writeText(8, "WAVE");
  writeText(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  writeText(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

$("generateNeuralNarrationBtn").addEventListener("click", async () => {
  const text = $("narrationText").value.trim();
  if (!text) {
    $("audioStatus").textContent = "Add narration text before generating speech.";
    return;
  }
  if (text.length > 3000) {
    $("audioStatus").textContent = "For this first on-device release, keep narration under 3,000 characters.";
    return;
  }
  if (ttsLoading) return;
  ttsLoading = true;
  $("generateNeuralNarrationBtn").disabled = true;
  try {
    if (!ttsEngine) {
      $("audioStatus").textContent = "Loading the on-device Kokoro voice model. First use downloads about 90 MB; keep this page open…";
      const module = await import("https://esm.sh/kokoro-js@1.2.1");
      ttsEngine = await module.KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
        dtype: "q8",
        device: "wasm"
      });
    }
    $("audioStatus").textContent = "Generating neural narration on this device…";
    const generated = await ttsEngine.generate(text, {
      voice: $("neuralVoice").value || "am_michael",
      speed: Number($("voiceRate").value) || 0.95
    });
    const blob = typeof generated.toBlob === "function" ? await generated.toBlob() : rawAudioToWavBlob(generated);
    narrationAudioFile = new File([blob], "infinity-narration.wav", { type: "audio/wav" });
    if (narrationPreviewUrl) URL.revokeObjectURL(narrationPreviewUrl);
    narrationPreviewUrl = URL.createObjectURL(narrationAudioFile);
    $("narrationPreview").src = narrationPreviewUrl;
    $("narrationPreview").classList.remove("hidden");
    $("downloadNarration").href = narrationPreviewUrl;
    $("downloadNarration").classList.remove("hidden");
    markProjectChanged();
    $("audioStatus").textContent = "Neural narration generated locally · " + (blob.size / 1048576).toFixed(1) + " MB WAV. It is now attached to the video render.";
  } catch (error) {
    ttsEngine = null;
    $("audioStatus").textContent = "Neural narration could not be generated: " + error.message + ". You can still use device voice preview or import a narration recording.";
  } finally {
    ttsLoading = false;
    $("generateNeuralNarrationBtn").disabled = false;
  }
});

function makeVisualPrompt(scene, index = 0) {
  const title = $("title").value.toLowerCase();
  if (!title.includes("toyota")) {
    return "Cinematic photorealistic automotive editorial image illustrating: " + scene + ". Premium campaign photography, believable engineering details, dramatic natural lighting, realistic materials, crisp composition, no text, no watermark.";
  }
  const car = "The same fictional graphite-silver GR GT-inspired prototype sports coupe in every exterior image: long low bonnet, cab-rear proportions, low roof, wide muscular fenders, deep front air intakes, sculpted aerodynamic sides, broad rear haunches, premium restrained design, dark graphite metallic paint, black wheels. Do not add Toyota badges or logos; this is an illustrative AI concept, not documentary photography of the real prototype. ";
  const shots = [
    "A dramatic front three-quarter hero reveal of the coupe emerging from a dark motorsport design studio, low camera, a narrow strip of cool light tracing the bonnet and front fender, cinematic negative space.",
    "A clean side-profile and front-three-quarter automotive design study of the same coupe on a dark studio turntable, showing its long bonnet, low roof and wide stance, premium controlled reflections.",
    "A photorealistic technical visualization of a four-litre twin-turbo V8 engine on a dark engineering workbench, visible turbochargers, intake plumbing and precision machined metal, dramatic macro lighting; no car body in frame.",
    "A technical CGI visualization of a rear transaxle assembly with an integrated electric motor and eight-speed gearbox, exposed gears and machined alloy housings, clean engineering studio, clearly illustrative.",
    "The same graphite-silver prototype coupe accelerating on a closed proving-ground race circuit, low tracking camera near the front wheel, motion blur in the background only, safe controlled test environment, no public road.",
    "A beautifully lit all-aluminium vehicle spaceframe and suspension mounting structure in a modern engineering laboratory, realistic brushed metal, precise joints and structural detail, no unsupported carbon-fibre claims.",
    "The same graphite-silver prototype coupe parked at the edge of a race circuit at golden hour, front three-quarter hero composition, dramatic sky, subtle track atmosphere, premium final reveal."
  ];
  return car + (shots[index] || ("A cinematic automotive editorial image illustrating: " + scene)) + " Photorealistic premium automotive photography, physically plausible proportions and materials, crisp detail, cinematic but believable lighting, no text, no watermark, no people, no extra wheels.";
}

function populateVisualScenes() {
  const scenesNow = getScenes();
  const select = $("visualScene");
  const previous = Number(select.value);
  select.replaceChildren();
  scenesNow.forEach((scene, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = "Scene " + (index + 1) + " — " + scene.slice(0, 48);
    select.append(option);
  });
  const chosen = Math.min(Number.isFinite(previous) ? previous : 0, Math.max(0, scenesNow.length - 1));
  select.value = String(chosen);
  $("visualPrompt").value = scenesNow.length ? makeVisualPrompt(scenesNow[chosen], chosen) : "";
  populateMovingScenes();
}
$("visualScene").addEventListener("change", () => {
  const sceneIndex = Number($("visualScene").value);
  const scene = getScenes()[sceneIndex];
  $("visualPrompt").value = scene ? makeVisualPrompt(scene, sceneIndex) : "";
  const existing = generatedImages.get(sceneIndex);
  if (existing) {
    $("visualPreview").src = existing.src;
    $("visualPreviewWrap").classList.remove("hidden");
  } else {
    $("visualPreviewWrap").classList.add("hidden");
  }
});
$("script").addEventListener("input", populateVisualScenes);
if (!$("narrationText").value.trim()) $("narrationText").value = getScenes().join(" ");
restoreCachedVisuals().catch(() => {});

async function generateVisualFor(index, customPrompt) {
  const prompt = (customPrompt || makeVisualPrompt(getScenes()[index] || "", index)).trim();
  const shape = $("visualShape").value;
  const cacheKey = visualCacheKey(prompt, shape);
  if (generatedImages.has(index)) {
    $("visualStatus").textContent = "Scene " + (index + 1) + " already has a visual. Reusing it — no queue needed.";
    return;
  }
  const cached = await readCachedVisual(cacheKey);
  if (cached && cached.blob) {
    const cachedUrl = URL.createObjectURL(cached.blob);
    const cachedImage = new Image();
    await new Promise((resolve, reject) => { cachedImage.onload = resolve; cachedImage.onerror = reject; cachedImage.src = cachedUrl; });
    generatedImages.set(index, cachedImage);
    generatedVisualUrls.push(cachedUrl);
    if (window.InfinityProject) window.InfinityProject.setVisualReady(index);
    clearExport();
    drawScene(index);
    if (Number($("visualScene").value) === index) {
      $("visualPreview").src = cachedUrl;
      $("visualPreviewWrap").classList.remove("hidden");
    }
    $("visualStatus").textContent = "Scene " + (index + 1) + " restored from your saved visual library. No queue used.";
    return;
  }
  if (!prompt) throw new Error("Write a visual prompt first.");
  const dimensions = shape === "landscape" ? { width: 512, height: 320 } :
    shape === "square" ? { width: 384, height: 384 } : { width: 320, height: 512 };
  $("visualStatus").textContent = "Submitting scene " + (index + 1) + " to the free community image queue…";
  const response = await fetch("https://aihorde.net/api/v2/generate/async", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": "0000000000",
      "Client-Agent": "InfinityVideoGenerator:0.2.0:community"
    },
    body: JSON.stringify({
      prompt,
      params: { ...dimensions, steps: 6, n: 1, cfg_scale: 5, sampler_name: "k_euler_a" },
      nsfw: false,
      censor_nsfw: true,
      models: ["Flux.1-Schnell fp8 (Compact)"],
      r2: true
    })
  });
  const submitted = await response.json().catch(() => ({}));
  if (!response.ok || !submitted.id) {
    throw new Error(submitted.message || submitted.error || "AI Horde rejected the request (" + response.status + ").");
  }

  const requestId = submitted.id;
  const started = Date.now();
  let check = null;
  while (Date.now() - started < 20 * 60 * 1000) {
    await new Promise(resolve => setTimeout(resolve, 4000));
    const statusResponse = await fetch("https://aihorde.net/api/v2/generate/check/" + encodeURIComponent(requestId));
    check = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok) throw new Error(check.message || "Could not check image queue (" + statusResponse.status + ").");
    if (check.faulted) throw new Error(check.message || "The community worker could not complete this image.");
    if (check.done) break;
    const queue = Number(check.queue_position);
    const wait = Number(check.wait_time);
    $("visualStatus").textContent = "Scene " + (index + 1) + " is waiting for a volunteer GPU · queue position " + (Number.isFinite(queue) ? queue : "unknown") + " · estimated wait " + (Number.isFinite(wait) ? Math.ceil(wait / 60) + " min" : "unknown") + ".";
  }
  if (!check || !check.done) throw new Error("This image remained in the community queue for 20 minutes. Try again later.");

  const resultResponse = await fetch("https://aihorde.net/api/v2/generate/status/" + encodeURIComponent(requestId));
  const result = await resultResponse.json().catch(() => ({}));
  if (!resultResponse.ok || !result.generations || !result.generations.length) {
    throw new Error(result.message || "The image job finished without returning an image.");
  }
  const imageUrl = result.generations[0].img;
  if (typeof imageUrl !== "string" || !imageUrl) throw new Error("The image service returned an invalid image.");
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("The generated image could not be loaded into the editor."));
    image.src = imageUrl.startsWith("data:") ? imageUrl : imageUrl.startsWith("http") ? imageUrl : "data:image/png;base64," + imageUrl;
  });
  generatedImages.set(index, image);
  if (window.InfinityProject) window.InfinityProject.setVisualReady(index);
  try {
    const assetResponse = await fetch(imageUrl);
    if (assetResponse.ok) await saveCachedVisual(cacheKey, await assetResponse.blob(), result.generations[0].model);
  } catch (_) {
    $("visualStatus").textContent = "Scene generated. This browser could not save a reusable local copy, so keep this tab open to reuse it.";
  }
  scenes = getScenes();
  clearExport();
  drawScene(index);
  if (Number($("visualScene").value) === index) {
    $("visualPreview").src = image.src;
    $("visualPreviewWrap").classList.remove("hidden");
  }
  $("visualStatus").textContent = "AI visual generated for scene " + (index + 1) + " · " + (result.generations[0].model || "community model") + ". It is ready for the video renderer.";
}

function visualSearchTerms(scene) {
  const title = $("title").value || "";
  return (title + " " + scene).replace(/[^a-z0-9 ]/gi," ").split(/\s+/).filter(w=>w.length>2).slice(0,12).join(" ");
}
async function findCommonsVisual(scene) {
  const q = visualSearchTerms(scene);
  const endpoint = "https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=" +
    encodeURIComponent(q) + "&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1200&format=json&origin=*";
  const response = await fetch(endpoint);
  if (!response.ok) throw new Error("Wikimedia search unavailable ("+response.status+").");
  const data = await response.json();
  const pages = Object.values((data.query && data.query.pages) || {});
  const allowed = pages.map(p => ({page:p, info:p.imageinfo && p.imageinfo[0]})).filter(x => {
    const m=x.info && x.info.extmetadata || {};
    const license=((m.LicenseShortName && m.LicenseShortName.value)||"").toLowerCase();
    return x.info && x.info.thumburl && (license.includes("creative commons") || license.includes("public domain") || /^cc\b/.test(license) || license==="cc0");
  });
  for (const item of allowed) {
    const info=item.info, meta=info.extmetadata||{};
    try {
      const asset=await fetch(info.thumburl);
      if(!asset.ok) continue;
      const blob=await asset.blob();
      if(!blob.type.startsWith("image/")) continue;
      return {
        blob,
        model:"Wikimedia Commons",
        attribution:{
          title:item.page.title || "Untitled image",
          artist:(meta.Artist && meta.Artist.value || "Author not listed").replace(/<[^>]*>/g,"").slice(0,300),
          license:(meta.LicenseShortName && meta.LicenseShortName.value)||"Licence details on source page",
          source:info.descriptionurl || info.url
        }
      };
    } catch (_) {}
  }
  return null;
}
async function makeLocalSceneGraphic(scene,index) {
  const [w,h] = $("visualShape").value==="landscape" ? [960,640] : $("visualShape").value==="square" ? [800,800] : [640,960];
  const c=document.createElement("canvas"); c.width=w; c.height=h;
  const g=c.getContext("2d");
  const grad=g.createLinearGradient(0,0,w,h); grad.addColorStop(0,"#183b62"); grad.addColorStop(.55,"#081a31"); grad.addColorStop(1,"#030914");
  g.fillStyle=grad; g.fillRect(0,0,w,h);
  for(let i=0;i<9;i++){g.beginPath();g.strokeStyle="rgba(125,180,235,"+(.08+i*.008)+")";g.lineWidth=3;g.arc(w*.78,h*.22,Math.min(w,h)*(.12+i*.065),0,Math.PI*2);g.stroke();}
  g.save(); g.translate(w*.5,h*.49);
  g.fillStyle="#111b29"; g.strokeStyle="#9cb8d5"; g.lineWidth=Math.max(3,w*.006);
  g.beginPath(); g.moveTo(-w*.39,h*.06); g.lineTo(-w*.31,-h*.08); g.lineTo(-w*.16,-h*.14); g.lineTo(-w*.07,-h*.22); g.lineTo(w*.19,-h*.22); g.lineTo(w*.31,-h*.10); g.lineTo(w*.39,h*.04); g.lineTo(w*.36,h*.13); g.lineTo(-w*.36,h*.13); g.closePath(); g.fill(); g.stroke();
  g.fillStyle="#050a12"; for(const x of [-.25,.25]){g.beginPath();g.arc(w*x,h*.12,w*.075,0,Math.PI*2);g.fill();g.stroke();}
  g.restore();
  g.fillStyle="#f1c76b";g.fillRect(w*.09,h*.78,w*.16,6);
  g.fillStyle="#f4f7fc";g.font="700 "+Math.round(w*.045)+"px Arial";
  const words=scene.split(/\s+/); let line="", y=h*.84;
  for(const word of words){const test=line?line+" "+word:word;if(g.measureText(test).width>w*.82){g.fillText(line,w*.09,y);y+=w*.06;line=word;}else line=test;}
  if(line)g.fillText(line,w*.09,y);
  g.fillStyle="#a8c2e4";g.font="18px monospace";g.fillText("INFINITY • ORIGINAL LOCAL GRAPHIC",w*.09,h*.95);
  return await new Promise(resolve=>c.toBlob(resolve,"image/png"));
}
async function installVisualAsset(index, blob, model, prompt, attribution) {
  const url=URL.createObjectURL(blob), image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
  generatedImages.set(index,image); generatedVisualUrls.push(url);
  if(window.InfinityProject) window.InfinityProject.setVisualReady(index);
  await saveCachedVisual(visualCacheKey(prompt,$("visualShape").value),blob,model,attribution);
  if(attribution) await saveProjectAsset("visual-credit-"+index,new Blob([JSON.stringify(attribution)],{type:"application/json"}),{...attribution,scene:index});
  const credit=$("visualCredit");
  if(credit) credit.textContent = attribution ? ("Scene "+(index+1)+" source: "+attribution.title+" · "+attribution.artist+" · "+attribution.license+". Source page: "+attribution.source) : (model==="Infinity Local Graphics" ? "Scene "+(index+1)+": original graphic created locally by Infinity Studio." : "Scene "+(index+1)+": "+model+".");
  clearExport(); drawScene(index);
  if(Number($("visualScene").value)===index){$("visualPreview").src=url;$("visualPreviewWrap").classList.remove("hidden");}
  return url;
}
async function generateVisualFor(index, customPrompt, allowQueue=false) {
  const scene=getScenes()[index] || "";
  const prompt=(customPrompt || makeVisualPrompt(scene,index)).trim();
  const shape=$("visualShape").value, key=visualCacheKey(prompt,shape);
  if(generatedImages.has(index)){ $("visualStatus").textContent="Scene "+(index+1)+" already has an image. Reusing it instantly."; return; }
  const cached=await readCachedVisual(key);
  if(cached && cached.blob){await installVisualAsset(index,cached.blob,cached.model||"Saved library",prompt,cached.attribution);$("visualStatus").textContent="Scene "+(index+1)+" restored from the on-device library. No queue.";return;}
  if(!prompt) throw new Error("Write a visual prompt first.");
  $("visualStatus").textContent="Searching reusable, openly licensed images for scene "+(index+1)+"…";
  try {
    const found=await findCommonsVisual(scene);
    if(found){await installVisualAsset(index,found.blob,found.model,prompt,found.attribution);$("visualStatus").textContent="Scene "+(index+1)+" sourced from Wikimedia Commons · "+found.attribution.license+". Attribution saved with the project.";return;}
  } catch(error) { $("visualStatus").textContent="Online image search unavailable; creating a local visual instead…"; }
  if(!allowQueue){
    $("visualStatus").textContent="No suitable openly licensed image found. Creating an original local scene graphic — no AI queue.";
    const blob=await makeLocalSceneGraphic(scene,index);
    if(!blob) throw new Error("This browser could not create a local scene graphic.");
    await installVisualAsset(index,blob,"Infinity Local Graphics",prompt,null);
    $("visualStatus").textContent="Scene "+(index+1)+" created locally. No queue, API key or paid credits used.";
    return;
  }
  await generateVisualFromHorde(index,prompt);
}

async function generateSelectedVisuals(allScenes, allowQueue=false) {
  if (visualBusy) return;
  const scenesNow = getScenes();
  if (!scenesNow.length) {
    $("visualStatus").textContent = "Add scene text before generating visuals.";
    return;
  }
  visualBusy = true;
  $("generateVisualBtn").disabled = true;
  $("generateAllVisualsBtn").disabled = true;
  if ($("generateQueuedVisualBtn")) $("generateQueuedVisualBtn").disabled = true;
  try {
    const indexes = allScenes ? scenesNow.map((_, index) => index) : [Number($("visualScene").value) || 0];
    for (const index of indexes) {
      const prompt = !allScenes && index === Number($("visualScene").value) ? $("visualPrompt").value : makeVisualPrompt(scenesNow[index], index);
      await generateVisualFor(index, prompt, allowQueue);
    }
    $("visualStatus").textContent = "Visual generation complete. " + generatedImages.size + " scene visual(s) are ready.";
  } catch (error) {
    $("visualStatus").textContent = "Visual generation stopped: " + error.message;
  } finally {
    visualBusy = false;
    $("generateVisualBtn").disabled = false;
    $("generateAllVisualsBtn").disabled = false;
    if ($("generateQueuedVisualBtn")) $("generateQueuedVisualBtn").disabled = false;
  }
}
$("generateVisualBtn").addEventListener("click", () => generateSelectedVisuals(false));
$("generateAllVisualsBtn").addEventListener("click", () => generateSelectedVisuals(true));
if ($("generateQueuedVisualBtn")) $("generateQueuedVisualBtn").addEventListener("click", () => generateSelectedVisuals(false, true));


function makeMovingPrompt(scene, index) {
  const car = "A dark graphite metallic Toyota GR GT-inspired prototype sports coupe, long front bonnet, low roof, wide muscular fenders, aggressive aerodynamic bodywork, front-engine rear-wheel-drive proportions, realistic premium automotive design. Keep the same car identity and paint colour throughout. This is an AI-generated illustrative concept, not documentary footage and not a claim to show the exact production vehicle. ";
  const shots = [
    "Opening hero reveal: the car emerges from deep shadow inside a dramatic modern motorsport studio, slow low-angle camera dolly toward its front three-quarter stance, subtle light sweep across the body, cinematic reveal.",
    "Exterior design showcase: smooth camera orbit from front three-quarter to side profile, emphasize the long bonnet, low roofline, wide stance and aerodynamic sculpting, premium automotive commercial cinematography.",
    "Powertrain visualization: cinematic technical visualization of a four-litre twin-turbo V8 engine, close mechanical details, turbochargers and moving components, controlled studio lighting, precise realistic engineering aesthetic, no text or labels.",
    "Hybrid drivetrain visualization: close-up technical cutaway of a rear transaxle and integrated electric motor, gears and mechanical components moving, camera gliding through the assembly, clearly illustrative CGI.",
    "Performance sequence: the same graphite prototype accelerates hard along a closed proving-ground circuit, low tracking camera follows the car through a fast corner, wheel motion and realistic road reflections, no public-road danger.",
    "Engineering sequence: camera glides across a lightweight all-aluminium vehicle frame, suspension mounting points and structural details in an advanced engineering studio, metallic reflections, realistic technical visualization.",
    "Final hero shot: the same prototype drives past camera on a race circuit at golden hour, then settles into a dramatic front three-quarter beauty shot, premium cinematic commercial finish."
  ];
  const shot = shots[index] || ("Cinematic automotive shot illustrating " + scene);
  return car + shot + " Photorealistic motion, stable geometry, coherent vehicle proportions, smooth natural camera movement, crisp detail, realistic lighting, no subtitles, no text, no watermark, no extra wheels, no distorted bodywork.";
}

function populateMovingScenes() {
  const scenesNow = getScenes();
  const select = $("videoScene");
  const previous = Number(select.value);
  select.replaceChildren();
  scenesNow.forEach((scene, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = "Scene " + (index + 1) + " — " + scene.slice(0, 44);
    select.append(option);
  });
  const chosen = Math.min(Number.isFinite(previous) ? previous : 0, Math.max(0, scenesNow.length - 1));
  select.value = String(chosen);
  $("videoPrompt").value = scenesNow.length ? makeMovingPrompt(scenesNow[chosen], chosen) : "";
}
$("videoScene").addEventListener("change", () => {
  const index = Number($("videoScene").value);
  const scene = getScenes()[index];
  $("videoPrompt").value = scene ? makeMovingPrompt(scene, index) : "";
  const clip = generatedVideos.get(index);
  if (clip) {
    $("movingVideoPreview").src = clip.url;
    $("movingVideoPreview").classList.remove("hidden");
    $("downloadMovingScene").href = clip.url;
    $("downloadMovingScene").classList.remove("hidden");
  } else {
    $("movingVideoPreview").classList.add("hidden");
    $("downloadMovingScene").classList.add("hidden");
  }
});
function invalidateGeneratedSceneMedia() {
  for (const clip of generatedVideos.values()) if (clip.url) URL.revokeObjectURL(clip.url);
  generatedVideos.clear();
  generatedImages.clear();
  if (window.InfinityProject && window.InfinityProject.resetGeneratedMedia) window.InfinityProject.resetGeneratedMedia();
  $("movingVideoPreview").removeAttribute("src");
  $("movingVideoPreview").classList.add("hidden");
  $("downloadMovingScene").classList.add("hidden");
  $("movingVideoStatus").textContent = "Scene text or order changed. Generate footage again for the updated scenes.";
}
function handleSceneScriptChange() {
  invalidateGeneratedSceneMedia();
  populateVisualScenes();
  populateMovingScenes();
}
$("script").addEventListener("input", handleSceneScriptChange);
$("videoPrompt").addEventListener("input", () => {
  const index = Number($("videoScene").value) || 0;
  const clip = generatedVideos.get(index);
  if (clip) {
    URL.revokeObjectURL(clip.url);
    generatedVideos.delete(index);
    if (window.InfinityProject) window.InfinityProject.setVideoReady(index, false);
  }
  markProjectChanged();
});
$("agnesReferenceImages").addEventListener("change", async event => {
  const files = [...(event.target.files || [])];
  if (files.length > 5) {
    event.target.value = "";
    agnesReferenceImages = [];
    $("agnesReferenceStatus").textContent = "Choose no more than five reference photos.";
    return;
  }
  if (files.some(file => !file.type.startsWith("image/") || file.size > 4 * 1024 * 1024)) {
    event.target.value = "";
    agnesReferenceImages = [];
    $("agnesReferenceStatus").textContent = "Use image files no larger than 4 MB each.";
    return;
  }
  try {
    agnesReferenceImages = await Promise.all(files.map(file => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read " + file.name));
      reader.readAsDataURL(file);
    })));
    $("agnesReferenceStatus").textContent = agnesReferenceImages.length
      ? agnesReferenceImages.length + " GR GT reference photo(s) loaded in this tab only. They are not saved in the project."
      : "No GR GT reference photos selected.";
    invalidateGeneratedSceneMedia();
    markProjectChanged();
  } catch (error) {
    agnesReferenceImages = [];
    $("agnesReferenceStatus").textContent = "Reference-photo error: " + error.message;
  }
});
$("agnesApiKey").addEventListener("input", event => { agnesApiKey = event.target.value.trim(); });
$("agnesApiKey").addEventListener("change", event => { agnesApiKey = event.target.value.trim(); });
$("clearAgnesKeyBtn").addEventListener("click", () => {
  agnesApiKey = "";
  $("agnesApiKey").value = "";
  $("movingVideoStatus").textContent = "Agnes API key cleared from this page session.";
});

async function generateMovingClip(index, prompt) {
  if (!agnesApiKey) throw new Error("Enter your free Agnes API key first. It is not stored by the app.");
  if (!$("agnesFreePriceConfirmed").checked) throw new Error("Confirm that your Agnes account currently shows $0 per second for Video 2.5 Flash.");
  const seconds = String($("videoDuration").value || "12");
  const status = $("movingVideoStatus");
  const waitBeforeSubmit = Math.max(0, 60000 - (Date.now() - lastAgnesSubmissionAt));
  if (waitBeforeSubmit > 0) {
    status.textContent = "Respecting Agnes free-key limit · waiting " + Math.ceil(waitBeforeSubmit / 1000) + " seconds before the next scene…";
    await new Promise(resolve => setTimeout(resolve, waitBeforeSubmit));
  }
  status.textContent = "Submitting AI video scene " + (index + 1) + " of " + getScenes().length + " to Agnes Video 2.5 Flash…";
  lastAgnesSubmissionAt = Date.now();
  const createResponse = await fetch("https://apihub.agnes-ai.com/v1/videos", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + agnesApiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify((() => {
      const useCarReference = agnesReferenceImages.length > 0 && [0, 1, 4, 6].includes(index);
      const referencePrompt = useCarReference
        ? prompt + " Use " + agnesReferenceImages.map((_, imageIndex) => "<Picture " + (imageIndex + 1) + ">").join(", ") +
          " as authoritative visual references for the exact Toyota GR GT prototype. Preserve the real prototype's visible body shape, proportions, front and rear design, lights, windows, wheels, aero details and graphite paint. Do not substitute another Toyota, GR GT3, Lexus, or generic supercar. Animate the referenced vehicle; do not redesign it. This remains AI-generated motion based on reference photos, not original Toyota documentary footage."
        : prompt;
      return {
        model: "agnes-video-2.5-flash",
        prompt: referencePrompt,
        seconds,
        mode: useCarReference ? "reference" : "text",
        ...(useCarReference ? { images: agnesReferenceImages } : {}),
        size: "720P",
        aspect_ratio: "16:9",
        n: 1
      };
    })())
  });
  const created = await createResponse.json().catch(() => ({}));
  if (!createResponse.ok) {
    const detail = created.detail || created.error?.message || created.message || "HTTP " + createResponse.status;
    throw new Error("Agnes video request failed: " + detail);
  }
  const videoId = created.video_id;
  if (!videoId) throw new Error("Agnes did not return a video_id. No clip was added.");

  const started = Date.now();
  let result = null;
  while (Date.now() - started < 30 * 60 * 1000) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    const pollUrl = "https://apihub.agnes-ai.com/agnesapi?video_id=" + encodeURIComponent(videoId) + "&model_name=agnes-video-2.5-flash";
    const pollResponse = await fetch(pollUrl, {
      headers: { "Authorization": "Bearer " + agnesApiKey }
    });
    result = await pollResponse.json().catch(() => ({}));
    if (!pollResponse.ok) throw new Error("Agnes status check failed: " + (result.detail || result.message || pollResponse.status));
    if (result.status === "failed") throw new Error(result.error || "Agnes could not generate this scene.");
    if (result.status === "completed") break;
    const progress = Number(result.progress);
    status.textContent = "Generating scene " + (index + 1) + " · " + (Number.isFinite(progress) ? progress + "%" : "waiting") + " · free community trial queue.";
  }
  if (!result || result.status !== "completed" || !result.url) {
    throw new Error("This video scene did not finish within 30 minutes. You can retry it later.");
  }

  status.textContent = "Downloading completed AI footage for scene " + (index + 1) + "…";
  const fileResponse = await fetch(result.url, { mode: "cors" });
  if (!fileResponse.ok) throw new Error("Could not download the generated video file (HTTP " + fileResponse.status + ").");
  const sourceBlob = await fileResponse.blob();
  if (!sourceBlob.size) throw new Error("Agnes returned an empty video file.");
  const videoBlob = sourceBlob.type.startsWith("video/") ? sourceBlob : new Blob([sourceBlob], { type: "video/mp4" });
  const objectUrl = URL.createObjectURL(videoBlob);
  const preview = document.createElement("video");
  preview.preload = "metadata";
  preview.playsInline = true;
  preview.src = objectUrl;
  await new Promise((resolve, reject) => {
    preview.onloadedmetadata = resolve;
    preview.onerror = () => reject(new Error("The generated MP4 could not be opened in this browser."));
  });
  const previous = generatedVideos.get(index);
  if (previous?.url) URL.revokeObjectURL(previous.url);
  generatedVideos.set(index, { blob: videoBlob, url: objectUrl, duration: preview.duration });
  await saveProjectAsset("moving-scene-" + index, videoBlob, { duration: preview.duration, scene: getScenes()[index] || "" });
  if (window.InfinityProject) {
    window.InfinityProject.setVideoReady(index);
    window.InfinityProject.setSceneDuration(index, Number(seconds));
  }
  clearExport();
  if (Number($("videoScene").value) === index) {
    $("movingVideoPreview").src = objectUrl;
    $("movingVideoPreview").classList.remove("hidden");
    $("downloadMovingScene").href = objectUrl;
    $("downloadMovingScene").classList.remove("hidden");
  }
  status.textContent = "Actual AI-generated moving footage ready for scene " + (index + 1) + " · " + preview.duration.toFixed(1) + " seconds · 720P.";
}

async function generateMovingScenes(allScenes) {
  if (movingVideoBusy) return;
  const scenesNow = getScenes();
  if (!scenesNow.length) {
    $("movingVideoStatus").textContent = "Add scene captions before generating moving footage.";
    return;
  }
  if (!agnesApiKey) {
    $("movingVideoStatus").textContent = "Enter your free Agnes API key. The key stays in memory and is never saved.";
    return;
  }
  if (!$("agnesFreePriceConfirmed").checked) {
    $("movingVideoStatus").textContent = "Check your Agnes dashboard and confirm the current $0/sec Flash price before generating.";
    return;
  }
  movingVideoBusy = true;
  $("script").disabled = true;
  $("timeline").style.pointerEvents = "none";
  $("timeline").style.opacity = "0.55";
  $("generateMovingSceneBtn").disabled = true;
  $("generateAllMovingScenesBtn").disabled = true;
  try {
    const indexes = allScenes ? scenesNow.map((_, index) => index) : [Number($("videoScene").value) || 0];
    for (const index of indexes) {
      const prompt = allScenes ? makeMovingPrompt(scenesNow[index], index) : $("videoPrompt").value.trim();
      await generateMovingClip(index, prompt);
    }
    $("movingVideoStatus").textContent = "Moving footage generation complete · " + generatedVideos.size + " of " + scenesNow.length + " scenes have AI video.";
  } catch (error) {
    $("movingVideoStatus").textContent = "AI video generation stopped: " + error.message;
  } finally {
    movingVideoBusy = false;
    $("script").disabled = false;
    $("timeline").style.pointerEvents = "";
    $("timeline").style.opacity = "";
    $("generateMovingSceneBtn").disabled = false;
    $("generateAllMovingScenesBtn").disabled = false;
  }
}
$("generateMovingSceneBtn").addEventListener("click", () => generateMovingScenes(false));
$("generateAllMovingScenesBtn").addEventListener("click", () => generateMovingScenes(true));


$("format").addEventListener("change", () => { if ($("format").value === "9:16") $("visualShape").value = "portrait"; markProjectChanged(); setCanvas(); });
["title", "script", "duration", "description", "privacy", "kids", "musicVolume", "narrationVolume", "generatedMusic", "narrationText"].forEach(id => {
  $(id).addEventListener("input", markProjectChanged);
  $(id).addEventListener("change", markProjectChanged);
});

$("previewBtn").addEventListener("click", () => {
  scenes = getScenes();
  updateCount();
  drawScene(0);
  $("renderStatus").textContent = "Preview ready. " + scenes.length + " scene(s) detected.";
});

async function renderVideo() {
  if (rendering) return;
  scenes = getScenes();
  if (!scenes.length) {
    $("renderStatus").textContent = "Add script text first.";
    return;
  }
  if (!window.MediaRecorder || !canvas.captureStream) {
    $("renderStatus").textContent = "This browser cannot record canvas video. Try the latest Chrome browser.";
    return;
  }

  rendering = true;
  clearExport();
  $("renderBtn").disabled = true;
  $("previewBtn").disabled = true;
  $("renderStatus").textContent = "Preparing video. Keep this page open…";
  setCanvas();

  const stream = canvas.captureStream(30);
  let audioContext = null;
  const audioElements = [];
  const fileAudioElements = [];
  const audioObjectUrls = [];
  const renderVideoElements = new Map();
  let musicNodes = [];
  let recorder = null;

  try {
    for (const [index, clip] of generatedVideos) {
      const video = document.createElement("video");
      video.preload = "auto";
      video.playsInline = true;
      video.loop = true;
      const renderUrl = URL.createObjectURL(clip.blob);
      audioObjectUrls.push(renderUrl);
      video.src = renderUrl;
      await new Promise((resolve, reject) => {
        video.oncanplay = resolve;
        video.onerror = () => reject(new Error("AI video scene " + (index + 1) + " could not be decoded for rendering."));
        video.load();
      });
      renderVideoElements.set(index, video);
    }
    activeVideoElements = renderVideoElements;
    if (audioFile || narrationAudioFile || $("generatedMusic").checked || generatedVideos.size) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Audio production is not supported by this browser.");
      audioContext = new AudioContextClass();
      await audioContext.resume();
      const destination = audioContext.createMediaStreamDestination();

      const addFileTrack = async (file, loop, volume) => {
        const element = new Audio();
        const objectUrl = URL.createObjectURL(file);
        audioObjectUrls.push(objectUrl);
        audioElements.push(element);
        fileAudioElements.push(element);
        element.src = objectUrl;
        element.loop = loop;
        const source = audioContext.createMediaElementSource(element);
        const gain = audioContext.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(destination);
        element.load();
        await new Promise(resolve => { element.oncanplay = resolve; element.onerror = resolve; });
      };
      const musicLevel = Math.max(0, Math.min(100, Number($("musicVolume").value) || 0)) / 100;
      const voiceLevel = Math.max(0, Math.min(100, Number($("narrationVolume").value) || 0)) / 100;
      if (audioFile) await addFileTrack(audioFile, true, musicLevel);
      if (narrationAudioFile) await addFileTrack(narrationAudioFile, false, voiceLevel);
      for (const video of activeVideoElements.values()) {
        const source = audioContext.createMediaElementSource(video);
        const videoGain = audioContext.createGain();
        videoGain.gain.value = 0.7;
        source.connect(videoGain).connect(destination);
        audioElements.push(video);
      }

      if ($("generatedMusic").checked) {
        const master = audioContext.createGain();
        master.gain.value = 0.16 * musicLevel;
        master.connect(destination);
        const filter = audioContext.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 850;
        filter.connect(master);
        const chords = [
          [130.81, 196.00, 261.63],
          [110.00, 164.81, 220.00],
          [87.31, 130.81, 174.61],
          [98.00, 146.83, 196.00]
        ];
        const oscillators = chords[0].map((frequency, index) => {
          const oscillator = audioContext.createOscillator();
          const voiceGain = audioContext.createGain();
          oscillator.type = index === 0 ? "triangle" : "sine";
          oscillator.frequency.value = frequency;
          voiceGain.gain.value = index === 0 ? 0.28 : 0.12;
          oscillator.connect(voiceGain).connect(filter);
          oscillator.start();
          musicNodes.push(oscillator, voiceGain);
          return oscillator;
        });
        let chordIndex = 0;
        const chordTimer = setInterval(() => {
          chordIndex = (chordIndex + 1) % chords.length;
          oscillators.forEach((oscillator, index) => oscillator.frequency.setTargetAtTime(chords[chordIndex][index], audioContext.currentTime, 0.8));
        }, 6000);
        musicNodes.push({ stop: () => clearInterval(chordTimer) });
      }
      destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      $("audioStatus").textContent = "Audio mix active: " + (narrationAudioFile ? "narration track, " : "") + (audioFile ? "your background audio, " : "") + ($("generatedMusic").checked ? "original ambient score." : "no generated score.");
    }

    const mimeType = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ].find(type => MediaRecorder.isTypeSupported(type)) || "";

    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data && event.data.size) chunks.push(event.data); };

    const recordingFinished = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
      recorder.onerror = event => reject(event.error || new Error("Video recording failed."));
    });

    recorder.start(1000);
    fileAudioElements.forEach(element => element.play().catch(() => {}));
    const sceneDurations = window.InfinityProject ? window.InfinityProject.getSceneDurations() : [];
    const sceneTransitions = window.InfinityProject ? window.InfinityProject.getSceneTransitions() : [];
    const defaultDuration = Number($("duration").value) || 5;
    const frameDelay = 1000 / 30;

    for (let i = 0; i < scenes.length; i++) {
      const movingVideo = renderVideoElements.get(i);
      if (movingVideo) {
        movingVideo.currentTime = 0;
        try { await movingVideo.play(); } catch (_) { movingVideo.muted = true; await movingVideo.play(); }
      }
      const secondsPerScene = Number(sceneDurations[i]) || defaultDuration;
      const sceneStart = performance.now();
      while (performance.now() - sceneStart < secondsPerScene * 1000) {
        const progress = Math.min(1, (performance.now() - sceneStart) / (secondsPerScene * 1000));
        drawScene(i, progress, sceneTransitions[i] || "cut");
        $("renderStatus").textContent = "Rendering scene " + (i + 1) + " of " + scenes.length + "…";
        await new Promise(resolve => setTimeout(resolve, frameDelay));
      }
      if (movingVideo) movingVideo.pause();
    }

    recorder.stop();
    videoBlob = await recordingFinished;
    if (!videoBlob.size) throw new Error("The browser returned an empty video. Try rendering again.");

    videoUrl = URL.createObjectURL(videoBlob);
    $("download").href = videoUrl;
    $("download").download = ($("title").value || "infinity-video")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".webm";
    $("download").classList.remove("hidden");
    $("finalVideoPreview").src = videoUrl;
    $("finalVideoPreview").classList.remove("hidden");
    $("uploadBtn").disabled = true;
    $("reviewConfirmed").checked = false;
    $("approveVideoBtn").disabled = false;
    $("approvalStatus").textContent = "Render ready. Watch the complete video, check its facts and sources, then approve this exact version.";
    $("renderStatus").textContent = "Render complete · " + (videoBlob.size / 1048576).toFixed(1) + " MB WebM. Review is required before upload.";
  } catch (error) {
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch (_) {}
    }
    clearExport();
    $("renderStatus").textContent = "Render error: " + error.message;
  } finally {
    audioElements.forEach(element => { element.pause(); element.src = ""; });
    renderVideoElements.forEach(element => { element.pause(); element.src = ""; });
    activeVideoElements = new Map();
    audioObjectUrls.forEach(url => URL.revokeObjectURL(url));
    musicNodes.forEach(node => { if (typeof node.stop === "function") node.stop(); else { try { node.stop(); } catch (_) {} } });
    stream.getTracks().forEach(track => track.stop());
    if (audioContext) await audioContext.close();
    rendering = false;
    $("renderBtn").disabled = false;
    $("previewBtn").disabled = false;
  }
}

$("renderBtn").addEventListener("click", renderVideo);

function connectYouTube() {
  const clientId = $("clientId").value.trim();
  if (!clientId) {
    $("connection").textContent = "Enter your Google OAuth Client ID first.";
    return;
  }
  if (!window.google || !google.accounts || !google.accounts.oauth2) {
    $("connection").textContent = "Google sign-in is still loading. Try again in a moment.";
    return;
  }

  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: "https://www.googleapis.com/auth/youtube.upload",
    callback: response => {
      if (response.error) {
        accessToken = null;
        $("connection").textContent = "Connection failed: " + response.error;
        $("uploadBtn").disabled = true;
        return;
      }
      accessToken = response.access_token;
      $("connection").textContent = "Connected for this browser session. Reconnect if authorization expires.";
      $("uploadBtn").disabled = !(videoBlob && approvedVideoBlob === videoBlob);
    }
  });
  tokenClient.requestAccessToken({ prompt: "consent" });
}

$("connectBtn").addEventListener("click", connectYouTube);

async function uploadYouTube() {
  if (!accessToken || !videoBlob || approvedVideoBlob !== videoBlob) {
    $("uploadStatus").textContent = "Connect YouTube, render the current project, and approve that exact render first.";
    return;
  }
  const title = $("title").value.trim();
  if (!title) {
    $("uploadStatus").textContent = "Add a video title.";
    return;
  }

  if (!window.confirm("Final check: do you approve uploading this exact video to your connected YouTube channel with the selected visibility: " + $("privacy").value.toUpperCase() + "?")) return;
  $("uploadBtn").disabled = true;
  $("uploadStatus").textContent = "Starting YouTube upload…";

  try {
    const metadata = {
      snippet: {
        title: title.slice(0, 100),
        description: $("description").value,
        tags: ["Africa Auto Sense", "automotive", "cars", "Toyota GR GT"]
      },
      status: {
        privacyStatus: $("privacy").value,
        selfDeclaredMadeForKids: $("kids").value === "true"
      }
    };

    const start = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(videoBlob.size),
          "X-Upload-Content-Type": videoBlob.type || "video/webm"
        },
        body: JSON.stringify(metadata)
      }
    );

    if (!start.ok) {
      const message = await start.text();
      throw new Error("YouTube setup failed (" + start.status + "): " + message.slice(0, 300));
    }

    const uploadUrl = start.headers.get("Location");
    if (!uploadUrl) throw new Error("YouTube did not return an upload address.");

    $("uploadStatus").textContent = "Uploading video to YouTube… keep this page open.";
    const upload = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": videoBlob.type || "video/webm" },
      body: videoBlob
    });

    const result = await upload.json();
    if (!upload.ok) throw new Error(result.error && result.error.message ? result.error.message : "Upload failed (" + upload.status + ").");

    $("uploadStatus").textContent = "YouTube accepted the upload. Video ID: " + result.id + " · https://youtu.be/" + result.id + " · Processing may continue on YouTube.";
  } catch (error) {
    $("uploadStatus").textContent = "Upload error: " + error.message;
  } finally {
    $("uploadBtn").disabled = !accessToken || !videoBlob || approvedVideoBlob !== videoBlob;
  }
}

$("reviewConfirmed").addEventListener("change", () => {
  $("approveVideoBtn").disabled = !videoBlob || !$("reviewConfirmed").checked;
});
$("approveVideoBtn").addEventListener("click", () => {
  if (!videoBlob || !$("reviewConfirmed").checked) {
    $("approvalStatus").textContent = "Watch and confirm the rendered video before approving.";
    return;
  }
  approvedVideoBlob = videoBlob;
  $("approvalStatus").textContent = "Approved for upload · this approval is tied to the current rendered video.";
  $("uploadBtn").disabled = !accessToken;
  $("uploadStatus").textContent = accessToken ? "Approved video ready. Press Publish and confirm once more." : "Approved. Connect your YouTube channel when ready to publish.";
});

$("uploadBtn").addEventListener("click", uploadYouTube);

scenes = getScenes();
populateVisualScenes();
populateMovingScenes();
setCanvas();
updateCount();
restoreProjectAssets().catch(() => { $("projectStatus").textContent = "Project draft restored; some saved media could not be reopened."; });

/* Free end-to-end build: AI stills from the community queue, then local studio rendering. */
const buildToyotaVideoBtn = $("buildToyotaVideoBtn");
if (buildToyotaVideoBtn) {
  buildToyotaVideoBtn.addEventListener("click", async () => {
    if (visualBusy || movingVideoBusy || rendering) return;
    const expectedScenes = getScenes();
    if (!expectedScenes.length) {
      $("visualStatus").textContent = "Add the Toyota scene script before building.";
      return;
    }
    buildToyotaVideoBtn.disabled = true;
    $("visualStatus").textContent = "Building with the instant workflow · reuse saved visuals, source licensed images, then create local graphics. No queue is used.";
    try {
      await generateSelectedVisuals(true, false);
      const missing = expectedScenes.map((_, i) => i).filter(i => !generatedImages.has(i));
      if (missing.length) {
        throw new Error("The free image queue did not return all scenes. Missing scene(s): " + missing.map(i => i + 1).join(", ") + ". Retry the build; completed images remain available in this tab.");
      }
      $("renderStatus").textContent = "All " + expectedScenes.length + " scene visuals are ready. Rendering the finished video locally with camera motion, captions and the available audio tracks…";
      await renderVideo();
      if (!videoBlob || !videoBlob.size) {
        throw new Error($("renderStatus").textContent || "The local video render did not finish.");
      }
      $("renderStatus").textContent = "Toyota video built successfully · " + (videoBlob.size / 1048576).toFixed(1) + " MB WebM. Watch it, then download. YouTube remains locked until your approval.";
      $("visualStatus").textContent = "Instant visual workflow complete · " + expectedScenes.length + "/" + expectedScenes.length + " scenes. No AI image queue was used.";
    } catch (error) {
      $("visualStatus").textContent = "Toyota build stopped: " + error.message;
    } finally {
      buildToyotaVideoBtn.disabled = false;
    }
  });
}

