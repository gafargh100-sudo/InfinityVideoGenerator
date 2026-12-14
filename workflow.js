/* Infinity production pipeline — YAAS-inspired, browser-native orchestration. */
(() => {
  const definitions = [
    { id: "brief", title: "Brief & fact-check", note: "Set the topic, script and source checks." },
    { id: "visuals", title: "Scene visuals", note: "Reuse saved assets, source licensed images, then use safe local fallbacks." },
    { id: "audio", title: "Narration & soundtrack", note: "Attach narration and optional music." },
    { id: "render", title: "Render video", note: "Build the complete video locally in this browser." },
    { id: "review", title: "Creator review", note: "Watch the export and approve this exact version." },
    { id: "publish", title: "YouTube publish", note: "Upload only after channel authorization and final confirmation." }
  ];
  const states = new Map(definitions.map(item => [item.id, { status: "pending", detail: "Waiting" }]));
  const root = document.getElementById("workflowStages");
  const summary = document.getElementById("workflowSummary");
  const progress = document.getElementById("workflowProgress");
  const labels = { pending: "Waiting", active: "In progress", done: "Complete", optional: "Optional", ready: "Ready for approval", error: "Needs attention", review: "Recheck after edit" };

  function render() {
    if (!root) return;
    root.replaceChildren();
    let completed = 0;
    definitions.forEach((item, index) => {
      const current = states.get(item.id);
      if (current.status === "done") completed++;
      const card = document.createElement("article");
      card.className = "workflow-step state-" + current.status;
      const number = document.createElement("span");
      number.className = "workflow-number";
      number.textContent = String(index + 1).padStart(2, "0");
      const copy = document.createElement("div");
      copy.className = "workflow-copy";
      const title = document.createElement("strong");
      title.textContent = item.title;
      const note = document.createElement("small");
      note.textContent = current.detail || item.note;
      copy.append(title, note);
      const badge = document.createElement("span");
      badge.className = "workflow-state";
      badge.textContent = labels[current.status] || current.status;
      card.append(number, copy, badge);
      root.append(card);
    });
    const percent = Math.round(completed / definitions.length * 100);
    if (progress) progress.style.width = percent + "%";
    if (summary) {
      const active = definitions.find(item => states.get(item.id).status === "active");
      const failed = definitions.find(item => states.get(item.id).status === "error");
      summary.textContent = failed ? failed.title + " needs attention." : active ? active.title + " is in progress." : completed === definitions.length ? "All workflow stages complete." : completed + " of " + definitions.length + " stages complete.";
    }
  }
  function setStage(id, status, detail) {
    if (!states.has(id)) return;
    states.set(id, { status, detail: detail || definitions.find(item => item.id === id).note });
    render();
  }
  function begin() {
    definitions.forEach(item => states.set(item.id, { status: "pending", detail: item.note }));
    render();
  }
  window.InfinityWorkflow = { begin, setStage, render };
  render();
})();
