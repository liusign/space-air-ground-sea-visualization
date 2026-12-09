(function () {
  "use strict";

  var colors = { auv: "#40cbd3", usv: "#4f8fd3", uav: "#f3ad4b", leo: "#ba86e8", shore: "#d2d8d7" };
  var roleY = { leo: 82, uav: 225, usv: 365, auv: 520, shore: 365 };
  var svgNS = "http://www.w3.org/2000/svg";
  var data = null;
  var index = 0;
  var timer = null;
  var playing = false;
  var phase = 0;
  var phaseStartedAt = performance.now();
  var speed = 1;
  var selectedId = null;
  var threeView = null;
  var is3D = false;
  var layoutMode = "presentation";
  var loading3D = false;

  function el(name, attrs) {
    var node = document.createElementNS(svgNS, name);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  // Schematic layer positions; physical coordinates remain in the 3D view.
  function nodePosition(node) {
    var n = Number(node.id.split("_").pop()) || 0;
    var xs = {auv: [150,290,430,570,710,850], usv:[230,500,770], uav:[230,500,770], leo:[500], shore:[920]};
    return {x: xs[node.role][n] || 500, y: roleY[node.role]};
  }

  function addGuide(y, label) {
    var group = document.querySelector("#fallback-guides");
    group.appendChild(el("line", { x1: 70, y1: y, x2: 940, y2: y, "class": "guide-line" }));
    var text = el("text", { x: 17, y: y + 4, "class": "guide-label" });
    text.textContent = label;
    group.appendChild(text);
  }

  function build(frame) {
    addGuide(roleY.leo, "Space");
    addGuide(roleY.uav, "Air");
    addGuide(roleY.usv, "Surface");
    addGuide(roleY.auv, "Underwater");
    var links = document.querySelector("#fallback-links");
    frame.links.forEach(function (link) {
      var srcNode = frame.nodes.find(function (node) { return node.id === link.src; });
      var dstNode = frame.nodes.find(function (node) { return node.id === link.dst; });
      if (!srcNode || !dstNode) return;
      var a = nodePosition(srcNode), b = nodePosition(dstNode);
      links.appendChild(el("line", { id: "fl-" + safeId(link.src + "-" + link.dst + "-" + link.type), x1: a.x, y1: a.y, x2: b.x, y2: b.y, "class": "fallback-link" }));
    });
    var nodes = document.querySelector("#fallback-nodes");
    frame.nodes.forEach(function (node) {
      var p = nodePosition(node);
      var group = el("g", { id: "fn-" + safeId(node.id), "class": "node-group", tabindex: "0" });
      group.setAttribute("transform", "translate(" + p.x + " " + p.y + ")");
      group.setAttribute("role", "button");
      group.setAttribute("aria-label", node.id + " node status");
      var title = el("title"); title.textContent = node.id.toUpperCase(); group.appendChild(title);
      group.appendChild(el("rect", {x:-51,y:-40,width:102,height:96,rx:10,"class":"node-hit"}));
      group.appendChild(el("image", {href:"assets/"+node.role+"-cutout.png",x:-48,y:-36,width:96,height:72,"class":"device-icon"}));
      var label = el("text", {x:0,y:-44,"class":"node-label"}); label.textContent=node.id.replaceAll("_"," ").toUpperCase(); group.appendChild(label);
      group.appendChild(el("rect", {x:-24,y:42,width:48,height:3,rx:1.5,fill:"#314653"}));
      group.appendChild(el("rect", {x:-24,y:42,width:0,height:3,rx:1.5,fill:colors[node.role],"class":"queue-fill"}));
      var queue=el("text",{x:0,y:57,"class":"queue-label"}); group.appendChild(queue);
      group.addEventListener("click", function(){inspect(node.id);});
      group.addEventListener("keydown", function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();inspect(node.id);}});
      nodes.appendChild(group);
    });
  }

  function safeId(value) { return value.replace(/[^a-zA-Z0-9_-]/g, "-"); }
  function pct(value) { return (Number(value || 0) * 100).toFixed(1) + "%"; }
  function setText(selector, value) { var node = document.querySelector(selector); if (node) node.textContent = value; }
  function queueByRole(frame, role) { return frame.nodes.filter(function (node) { return node.role === role; }).reduce(function (sum, node) { return sum + node.queue; }, 0); }

  function playbackPhase() {
    return Math.min(1, phase + (playing ? (performance.now() - phaseStartedAt) * speed / 1000 : 0));
  }
  function syncThree() {
    if (!threeView || !is3D) return;
    // At the episode end, hold the last position; do not fly backwards to frame 0.
    threeView.update(data.steps[index], selectedId, {
      playing: playing, phase: phase, startedAt: phaseStartedAt, speed: speed,
      nextFrame: data.steps[Math.min(index + 1, data.steps.length - 1)]
    });
  }
  function scheduleAdvance() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (playing) timer = setTimeout(function () {
      timer = null;
      if(index >= data.steps.length - 1) { play(); phase=1; syncThree(); return; }
      render(index + 1);
    }, Math.max(0, (1 - playbackPhase()) * 1000 / speed));
  }
  function refreshTraffic(frame,seconds=frame.t) {
    frame.links.forEach(function (link) {
      var line = document.querySelector("#fl-" + safeId(link.src + "-" + link.dst + "-" + link.type));
      if (!line) return;
      var active = window.FAR_PAC_TASK_LINKS.isActive(frame,link,seconds);
      line.style.display = active ? '' : 'none';
      line.setAttribute("class", "fallback-link" + (!Array.isArray(frame.transfers)&&window.FAR_PAC_TASK_LINKS.getMode()==='record'&&!link.available ? " outage" : active ? " active" : ""));
    });
    setText('#timeline-event',window.FAR_PAC_TASK_LINKS.describe(frame,seconds));
    setText('#traffic-source',window.FAR_PAC_TASK_LINKS.getMode()==='demo'?'Illustrative animation · Replay data unchanged':'Environment transfers · Controlled routing');
  }

  function render(next) {
    if (!data) return;
    index = Math.max(0, Math.min(data.steps.length - 1, Math.round(next)));
    phase = 0; phaseStartedAt = performance.now();
    scheduleAdvance();
    var frame = data.steps[index], m = frame.metrics;
    refreshTraffic(frame);
    var slot=frame.t;
    setText('#stage-title',slot<6?'01 / Preparing tasks':slot<18?'02 / First tasks arrive':slot<34?'03 / More AUVs join':slot<65?'04 / Parallel routes':slot<140?'05 / Satellite relay active':'06 / Continued delivery');
    var events=frame.transfers||[];
    setText('#stage-detail',events.length?events.length+' successful transfers · Tasks '+events.slice(0,4).map(function(e){return '#'+e.taskId;}).join(' / '):'Waiting for a contact window · Scheduling queues');
    frame.nodes.forEach(function (node) {
      var group = document.querySelector("#fn-" + safeId(node.id));
      if (!group) return;
      var q = group.querySelector(".queue-label"); if (q) q.textContent = "Q " + node.queue;
      group.querySelector(".queue-fill").setAttribute("width", 48 * Math.min(1, node.queue / Math.max(1,node.queueCapacity)));
    });
    setText("#clock-label", "Slot " + String(frame.t).padStart(3, "0") + " / " + data.config.episodeLength);
    setText("#metric-completion", pct(m.completion_ratio)); setText("#metric-aoi", Number(m.average_aoi).toFixed(2));
    setText("#metric-deadline", pct(m.deadline_violation_rate)); setText("#metric-secure", pct(m.secure_delivery_ratio));
    setText("#task-count", frame.tasks.length + " tasks in transit"); setText("#queue-auv", queueByRole(frame, "auv"));
    setText("#queue-usv", queueByRole(frame, "usv")); setText("#queue-uav", queueByRole(frame, "uav"));
    setText("#queue-terminal", queueByRole(frame, "leo") + queueByRole(frame, "shore"));
    setText("#generated-count", Math.round(m.generated_tasks)); setText("#completed-count", Math.round(m.completed_tasks));
    setText("#timeout-count", Math.round(m.timeout_tasks)); setText("#outage-count", Math.round(m.contact_outage_events));
    setText("#energy-count", Number(m.total_consumed_energy).toFixed(1)); setText("#timeline-current", formatTime(index));
    var range = document.querySelector("#timeline"); if (range) range.value = index;
    if(selectedId) inspect(selectedId);
    else syncThree();
  }

  function formatTime(value) { var total = value + 1; return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0"); }
  function inspect(id) {
    if (!data) return;
    var frame = data.steps[index], node = frame.nodes.find(function (item) { return item.id === id; }); if (!node) return;
    selectedId = id;
    syncThree();
    document.querySelectorAll(".node-group").forEach(function(g){g.classList.toggle("selected",g.id==="fn-"+safeId(id));});
    setText("#inspector-title", id.replace("_", " ").toUpperCase()); setText("#inspector-role", node.role.toUpperCase());
    document.querySelector("#inspector-empty").hidden = true; document.querySelector("#inspector-data").hidden = false;
    setText("#node-queue", node.queue + " / " + node.queueCapacity); setText("#node-load", Math.round(node.cpuLoad * 100) + "%");
    setText("#node-energy", Math.round(node.energy * 100) + "%"); setText("#node-action", frame.actions[id] ? frame.actions[id].label.replaceAll("_", " ") : "shore service");
  }

  function play() {
    if(!playing && index===data.steps.length-1 && phase>=1) render(0);
    phase = playbackPhase();
    phaseStartedAt = performance.now();
    playing = !playing;
    scheduleAdvance();
    var button = document.querySelector("#play-toggle");
    button.textContent = playing ? "Ⅱ" : "▶";
    button.classList.toggle("playing", playing);
    button.setAttribute("aria-label", playing ? "Pause replay" : "Play replay");
    syncThree();
  }

  function showView(next) {
    is3D = next;
    document.querySelector("#scene-fallback").hidden = next;
    document.querySelector("#coastal-camera-controls").hidden = !next;
    if(!next)document.querySelector("#app").classList.remove("cinematic");
    document.querySelector("#scene-fallback").setAttribute("aria-hidden", String(next));
    document.querySelector("#scene-container").setAttribute("aria-hidden", String(!next));
    document.querySelector("#scene-panel").classList.toggle("view-3d", next);
    var button = document.querySelector("#enable-3d");
    button.innerHTML = next ? '2D <span>2D view</span>' : '3D <span>3D view</span>';
    button.title = next ? "Return to the 2D view" : "Enable the WebGL 3D view";
    button.setAttribute("aria-pressed", String(next));
    button.classList.toggle("active", next);
    document.querySelector("#reset-camera").hidden = !next;
    document.querySelector("#layout-mode").hidden = !next;
    document.querySelector("#presentation-camera").hidden = !next;
    document.querySelector("#toggle-labels").hidden = !next;
    setText(".scene-hint", next ? "Drag to orbit · Right-drag to pan · Scroll to zoom · Click a device to inspect" : "Layered topology · Positions are schematic · Click a node to inspect");
    if (threeView) { syncThree(); threeView.setVisible(next); }
    window.dispatchEvent(new Event('resize'));
  }

  function failed3D(error) {
    if (threeView) { var oldView = threeView; threeView = null; oldView.dispose(); }
    showView(false);
    var button = document.querySelector("#enable-3d");
    button.disabled = false;
    loading3D = false;
    document.querySelector("#view-status").hidden = false;
    setText("#view-status-text", "Unable to start the 3D view: " + error.message + " You can continue in 2D or retry the 3D view.");
  }

  function enable3D() {
    if (loading3D) return;
    if (threeView) { showView(!is3D); return; }
    loading3D = true;
    var button = document.querySelector("#enable-3d");
    button.disabled = true;
    button.textContent = "Loading 3D…";
    document.querySelector("#view-status").hidden = true;
    function start() {
      try {
        threeView = window.FAR_PAC_3D.createThreeView({ onSelect: inspect, onError: failed3D });
        window.FAR_PAC_ACTIVE_VIEW=threeView;
        document.querySelector("#toggle-labels").classList.add("active");
        document.querySelector("#toggle-labels").setAttribute("aria-pressed", "true");
        layoutMode = "presentation";
        document.querySelector("#layout-mode").innerHTML = "⇄ <span>Original positions</span>";
        loading3D = false; button.disabled = false;
        showView(true);
      } catch (error) { failed3D(error); }
    }
    if (window.FAR_PAC_3D) { start(); return; }
    // Classic, locally bundled script also works from file:// (no ES-module CORS).
    var script = document.createElement("script");
    script.src = "app.bundle.js?v=coastal-multihop-v6";
    script.onload = function () {
      script.remove();
      if (!window.FAR_PAC_3D) { failed3D(new Error("Unable to initialize the 3D scripts")); return; }
      start();
    };
    script.onerror = function () { script.remove(); failed3D(new Error("Unable to load app.bundle.js. Extract the entire folder first.")); };
    document.body.appendChild(script);
  }

  function initialize(payload) {
    data = payload; window.__fallbackReplay = payload;
    build(data.steps[0]); render(0);
    document.querySelector("#scene-fallback").setAttribute("aria-hidden","false");
    setText(".scene-hint", "Layered topology · Positions are schematic · Click a node to inspect");
    document.querySelector("#scene-fallback").classList.add("ready");
    document.querySelector("#loading-screen").classList.add("hidden");
    setText("#scenario-label", data.method + " · " + data.scenario); setText("#episode-seed", "Seed " + data.episodes[0].seed);
    var range = document.querySelector("#timeline"); range.max = data.steps.length - 1;
    setText('#timeline-duration',formatTime(data.steps.length-1));
    document.querySelector("#play-toggle").addEventListener("click", play);
    document.querySelector("#step-back").addEventListener("click", function () { render(index - 1); });
    document.querySelector("#step-forward").addEventListener("click", function () { render(index + 1); });
    range.addEventListener("input", function () { if (playing) play(); render(Number(range.value)); });
    document.querySelector("#speed-select").addEventListener("change", function (event) {
      phase = playbackPhase(); phaseStartedAt = performance.now();
      speed = Number(event.target.value); scheduleAdvance(); syncThree();
    });
    document.querySelector('#traffic-mode').addEventListener('change',function(){
      window.FAR_PAC_TASK_LINKS.setMode(this.value);
      refreshTraffic(data.steps[index],data.steps[index].t+playbackPhase());syncThree();
    });
    document.querySelector("#enable-3d").addEventListener("click", enable3D);
    document.querySelector("#layout-mode").addEventListener("click", function () {
      if (!threeView) return;
      layoutMode = threeView.setLayout(layoutMode === "presentation" ? "original" : "presentation");
      document.querySelector("#layout-mode").innerHTML = layoutMode === "presentation" ? "⇄ <span>Original positions</span>" : "⇄ <span>Coastal layout</span>";
    });
    document.querySelector("#presentation-camera").addEventListener("click", function () {
      if (!threeView) return;
      if (!document.querySelector("#app").classList.contains("expanded")) document.querySelector("#expand-scene").click();
      layoutMode = threeView.setLayout("presentation");
      document.querySelector("#layout-mode").innerHTML = "⇄ <span>Original positions</span>";
    });
    document.querySelector("#reset-camera").addEventListener("click", function () { if (threeView) threeView.resetCamera(); });
    document.querySelector("#toggle-labels").addEventListener("click", function () {
      if (!threeView) return;
      var visible = threeView.toggleLabels();
      this.classList.toggle("active", visible); this.setAttribute("aria-pressed", String(visible));
    });
    ['overview','ship','underwater','coast'].forEach(function(mode){
      document.querySelector('#camera-'+mode).addEventListener('click',function(){
        if(!threeView)return;threeView.setCameraMode(mode);
        document.querySelector('#camera-tour').setAttribute('aria-pressed','false');
      });
    });
    document.querySelector('#camera-tour').addEventListener('click',function(){
      if(!threeView)return;var next=this.getAttribute('aria-pressed')!=='true';
      if(next&&!playing)play();threeView.setTour(next);this.setAttribute('aria-pressed',String(next));
    });
    document.querySelector('#camera-clean').addEventListener('click',function(){
      var active=document.querySelector('#app').classList.toggle('cinematic');
      this.textContent=active?'Exit clean view':'Clean view';this.setAttribute('aria-pressed',String(active));
      window.FAR_PAC_CAMERA_CONTROLS.setCollapsed(active);
      window.dispatchEvent(new Event('resize'));
    });
    document.addEventListener('keydown',function(event){if(event.key==='Escape'&&document.querySelector('#app').classList.contains('cinematic'))document.querySelector('#camera-clean').click();});
    // Open directly into the coastal scene; the 2D replay remains one click away.
    window.addEventListener('load',function(){if(!document.querySelector('#app').classList.contains('expanded'))document.querySelector('#expand-scene').click();enable3D();if(!playing)play();},{once:true});
    document.querySelector("#dismiss-view-status").addEventListener("click", function () { document.querySelector("#view-status").hidden = true; });
  }

  function failed(error) {
    document.querySelector("#loading-screen").classList.add("hidden");
    document.querySelector("#runtime-error").hidden = false;
    setText("#runtime-error-text", error.message);
  }

  if (window.FAR_PAC_REPLAY) {
    initialize(window.FAR_PAC_REPLAY);
  } else {
    fetch("replay.json").then(function (response) {
      if (!response.ok) throw new Error("replay.json HTTP " + response.status);
      return response.json();
    }).then(initialize).catch(failed);
  }
})();
