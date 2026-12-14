const $ = id => document.getElementById(id);
const canvas = $("stage");
const ctx = canvas.getContext("2d", { alpha: false });

let images = [];
let audioFile = null;
let videoBlob = null;
let videoUrl = null;
let accessToken = null;
let tokenClient = null;
let scenes = [];
let rendering = false;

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
  $("uploadBtn").disabled = true;
  $("download").classList.add("hidden");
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

function drawScene(index, progress = 0) {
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

  const image = images.length ? images[index % images.length] : null;
  if (image) {
    const boxY = h * .10, boxH = h * .56;
    const scale = Math.max(w / image.width, boxH / image.height) * (1 + progress * .08);
    const iw = image.width * scale, ih = image.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, boxY, w, boxH);
    ctx.clip();
    ctx.drawImage(image, (w - iw) / 2, boxY + (boxH - ih) / 2, iw, ih);
    ctx.restore();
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
  $("renderStatus").textContent = audioFile ? "Audio selected: " + audioFile.name : "Audio removed.";
});

$("format").addEventListener("change", () => { markProjectChanged(); setCanvas(); });
["title", "script", "duration", "description", "privacy", "kids"].forEach(id => {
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
  let audioElement = null;
  let audioObjectUrl = null;
  let recorder = null;

  try {
    if (audioFile) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Audio playback is not supported by this browser.");
      audioContext = new AudioContextClass();
      await audioContext.resume();
      audioElement = new Audio();
      audioObjectUrl = URL.createObjectURL(audioFile);
      audioElement.src = audioObjectUrl;
      audioElement.loop = true;
      await audioElement.play();
      const source = audioContext.createMediaElementSource(audioElement);
      const destination = audioContext.createMediaStreamDestination();
      source.connect(destination);
      destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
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
    const sceneDurations = window.InfinityProject ? window.InfinityProject.getSceneDurations() : [];
    const defaultDuration = Number($("duration").value) || 5;
    const frameDelay = 1000 / 30;

    for (let i = 0; i < scenes.length; i++) {
      const secondsPerScene = Number(sceneDurations[i]) || defaultDuration;
      const sceneStart = performance.now();
      while (performance.now() - sceneStart < secondsPerScene * 1000) {
        const progress = Math.min(1, (performance.now() - sceneStart) / (secondsPerScene * 1000));
        drawScene(i, progress);
        $("renderStatus").textContent = "Rendering scene " + (i + 1) + " of " + scenes.length + "…";
        await new Promise(resolve => setTimeout(resolve, frameDelay));
      }
    }

    recorder.stop();
    videoBlob = await recordingFinished;
    if (!videoBlob.size) throw new Error("The browser returned an empty video. Try rendering again.");

    videoUrl = URL.createObjectURL(videoBlob);
    $("download").href = videoUrl;
    $("download").download = ($("title").value || "infinity-video")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".webm";
    $("download").classList.remove("hidden");
    $("uploadBtn").disabled = !accessToken;
    $("renderStatus").textContent = "Render complete · " + (videoBlob.size / 1048576).toFixed(1) + " MB WebM. Download it or upload it to YouTube.";
  } catch (error) {
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch (_) {}
    }
    clearExport();
    $("renderStatus").textContent = "Render error: " + error.message;
  } finally {
    if (audioElement) {
      audioElement.pause();
      audioElement.src = "";
    }
    if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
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
      $("uploadBtn").disabled = !videoBlob;
    }
  });
  tokenClient.requestAccessToken({ prompt: "consent" });
}

$("connectBtn").addEventListener("click", connectYouTube);

async function uploadYouTube() {
  if (!accessToken || !videoBlob) {
    $("uploadStatus").textContent = "Connect YouTube and render the current project first.";
    return;
  }
  const title = $("title").value.trim();
  if (!title) {
    $("uploadStatus").textContent = "Add a video title.";
    return;
  }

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
    $("uploadBtn").disabled = !accessToken || !videoBlob;
  }
}

$("uploadBtn").addEventListener("click", uploadYouTube);

scenes = getScenes();
setCanvas();
updateCount();
