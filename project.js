(() => {
  const $ = id => document.getElementById(id);
  const script = $("script");
  const host = $("timeline");
  if (!script || !host) return;

  const STORAGE_KEY = "infinity-video-project-v2";
  const defaults = { title: $("title").value, script: script.value, format: $("format").value, duration: $("duration").value, description: $("description").value };
  let durations = [];
  let transitions = [];
  let visualReady = [];
  let videoReady = [];

  function readScenes() {
    return script.value.split(/\n+/).map(text => text.trim()).filter(Boolean);
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        title: $("title").value, script: script.value, format: $("format").value,
        duration: $("duration").value, description: $("description").value,
        sceneDurations: durations,
        sceneTransitions: transitions,
        musicVolume: $("musicVolume").value,
        narrationVolume: $("narrationVolume").value,
        generatedMusic: $("generatedMusic").checked,
        narrationText: $("narrationText").value,
        neuralVoice: $("neuralVoice").value,
        voiceRate: $("voiceRate").value,
        videoDuration: $("videoDuration").value,
        videoScene: $("videoScene").value,
        videoPrompt: $("videoPrompt").value,
        privacy: $("privacy").value,
        kids: $("kids").value
      }));
      $("projectStatus").textContent = "Project saved on this device.";
    } catch (_) {
      $("projectStatus").textContent = "This browser could not save the project locally.";
    }
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!saved) return;
      if (typeof saved.title === "string") $("title").value = saved.title;
      if (typeof saved.script === "string") script.value = saved.script;
      if (typeof saved.format === "string") $("format").value = saved.format;
      if (typeof saved.duration === "string") $("duration").value = saved.duration;
      if (typeof saved.description === "string") $("description").value = saved.description;
      durations = Array.isArray(saved.sceneDurations) ? saved.sceneDurations : [];
      transitions = Array.isArray(saved.sceneTransitions) ? saved.sceneTransitions : [];
      if (typeof saved.musicVolume === "string") $("musicVolume").value = saved.musicVolume;
      if (typeof saved.narrationVolume === "string") $("narrationVolume").value = saved.narrationVolume;
      if (typeof saved.generatedMusic === "boolean") $("generatedMusic").checked = saved.generatedMusic;
      if (typeof saved.narrationText === "string") $("narrationText").value = saved.narrationText;
      if (typeof saved.neuralVoice === "string") $("neuralVoice").value = saved.neuralVoice;
      if (typeof saved.voiceRate === "string") $("voiceRate").value = saved.voiceRate;
      if (typeof saved.videoDuration === "string") $("videoDuration").value = saved.videoDuration;
      if (typeof saved.videoScene === "string") $("videoScene").value = saved.videoScene;
      if (typeof saved.videoPrompt === "string") $("videoPrompt").value = saved.videoPrompt;
      if (typeof saved.privacy === "string") $("privacy").value = saved.privacy;
      if (typeof saved.kids === "string") $("kids").value = saved.kids;
      $("projectStatus").textContent = "Saved project restored from this device.";
    } catch (_) {
      $("projectStatus").textContent = "Saved project could not be restored.";
    }
  }

  function render() {
    const scenes = readScenes();
    host.replaceChildren();
    $("timelineCount").textContent = scenes.length + " scenes";
    if (!durations.length) durations = scenes.map(() => Number($("duration").value) || 5);
    durations = scenes.map((_, i) => Number(durations[i]) || Number($("duration").value) || 5);
    transitions = scenes.map((_, i) => transitions[i] === "fade" ? "fade" : "cut");
    visualReady = scenes.map((_, i) => Boolean(visualReady[i]));
    videoReady = scenes.map((_, i) => Boolean(videoReady[i]));

    scenes.forEach((scene, index) => {
      const card = document.createElement("article");
      card.className = "scene-card";
      const top = document.createElement("div");
      top.className = "scene-card-top";
      const number = document.createElement("strong");
      number.textContent = "SCENE " + String(index + 1).padStart(2, "0");
      const status = document.createElement("span");
      status.className = "scene-state";
      status.textContent = videoReady[index] ? "AI video ready" : visualReady[index] ? "AI image ready" : "Visual needed";
      top.append(number, status);

      const copy = document.createElement("p");
      copy.textContent = scene;
      const controls = document.createElement("div");
      controls.className = "scene-controls";
      const time = document.createElement("label");
      time.className = "scene-time";
      time.textContent = "Duration";
      const select = document.createElement("select");
      [3,4,5,6,7,8,10,12].forEach(seconds => {
        const option = document.createElement("option");
        option.value = String(seconds);
        option.textContent = seconds + " sec";
        option.selected = durations[index] === seconds;
        select.append(option);
      });
      select.addEventListener("change", () => {
        durations[index] = Number(select.value);
        save();
        updateTotal();
      });
      time.append(select);

      const transitionLabel = document.createElement("label");
      transitionLabel.className = "scene-time";
      transitionLabel.textContent = "Transition";
      const transitionSelect = document.createElement("select");
      [["cut", "Cut"], ["fade", "Fade through black"]].forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        option.selected = transitions[index] === value;
        transitionSelect.append(option);
      });
      transitionSelect.addEventListener("change", () => {
        transitions[index] = transitionSelect.value;
        save();
      });
      transitionLabel.append(transitionSelect);

      const up = document.createElement("button");
      up.type = "button"; up.className = "scene-move"; up.textContent = "↑";
      up.disabled = index === 0;
      up.setAttribute("aria-label", "Move scene up");
      up.addEventListener("click", () => move(index, -1));
      const down = document.createElement("button");
      down.type = "button"; down.className = "scene-move"; down.textContent = "↓";
      down.disabled = index === scenes.length - 1;
      down.setAttribute("aria-label", "Move scene down");
      down.addEventListener("click", () => move(index, 1));
      controls.append(time, transitionLabel, up, down);
      card.append(top, copy, controls);
      host.append(card);
    });
    updateTotal();
  }

  function updateTotal() {
    const total = durations.reduce((sum, value) => sum + (Number(value) || 0), 0);
    $("timelineTotal").textContent = total + " seconds total";
  }

  function move(index, offset) {
    const scenes = readScenes();
    const target = index + offset;
    if (target < 0 || target >= scenes.length) return;
    [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
    [durations[index], durations[target]] = [durations[target], durations[index]];
    [transitions[index], transitions[target]] = [transitions[target], transitions[index]];
    [visualReady[index], visualReady[target]] = [visualReady[target], visualReady[index]];
    [videoReady[index], videoReady[target]] = [videoReady[target], videoReady[index]];
    script.value = scenes.join("\n");
    script.dispatchEvent(new Event("input", { bubbles: true }));
    render();
    save();
  }

  restore();
  render();
  [ "title", "script", "format", "duration", "description", "musicVolume", "narrationVolume", "generatedMusic", "narrationText", "neuralVoice", "voiceRate", "videoDuration", "videoScene", "videoPrompt", "privacy", "kids" ].forEach(id => {
    $(id).addEventListener("input", () => { render(); save(); });
    $(id).addEventListener("change", () => { render(); save(); });
  });
  $("saveProjectBtn").addEventListener("click", save);
  $("restoreProjectBtn").addEventListener("click", () => { restore(); render(); });
  $("previewBtn").addEventListener("click", render);
  window.InfinityProject = {
    getSceneDurations: () => durations.slice(),
    getSceneTransitions: () => transitions.slice(),
    setVisualReady: index => { visualReady[index] = true; render(); },
    setVideoReady: index => { videoReady[index] = true; render(); },
    setSceneDuration: (index, seconds) => { durations[index] = Number(seconds) || durations[index]; save(); render(); updateTotal(); },
    resetGeneratedMedia: () => { visualReady = []; videoReady = []; render(); },
    getTotalDuration: () => durations.reduce((sum, value) => sum + (Number(value) || 0), 0),
    render
  };
})();