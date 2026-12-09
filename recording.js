(function () {
  'use strict';
  const button = document.querySelector('#record-video');
  const WIDTH = 3640, HEIGHT = 2048, FPS = 24;
  const announce = message => window.FAR_PAC_CAPTURE.announce(message);
  let session = null;
  const playButton = () => document.querySelector('#play-toggle');
  const playing = () => playButton().getAttribute('aria-label') === 'Pause replay';
  function setPlaying(value) {
    const control = playButton(), disabled = control.disabled;
    control.disabled = false;
    if (playing() !== value) control.click();
    control.disabled = disabled;
  }
  function elapsed(s) { return s.activeMs + (s.activeSince === null ? 0 : performance.now() - s.activeSince); }
  function clock(ms) { const seconds = Math.floor(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }

  function createRecorder(stream) {
    const formats = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8'];
    for (const mimeType of formats) {
      if (!MediaRecorder.isTypeSupported(mimeType)) continue;
      try { return new MediaRecorder(stream, {mimeType, videoBitsPerSecond:32_000_000}); }
      catch (_) { /* Try the next browser-supported codec. */ }
    }
    throw new Error('Unable to create a video encoder. Use the latest Chrome or Edge.');
  }

  function cleanup(s) {
    clearInterval(s.timer);
    s.unsubscribe?.();
    s.stream?.getTracks().forEach(track => track.stop());
    document.removeEventListener('visibilitychange', s.visibility);
    window.removeEventListener('resize', s.fit);
    window.removeEventListener('beforeunload', s.beforeUnload);
    if (s.locked) {
      setPlaying(false);
      s.container.style.cssText = s.containerStyle;
      s.state.renderer.setPixelRatio(s.pixelRatio);
      for (const [element, disabled] of s.disabled) element.disabled = disabled;
      document.querySelector('#app').classList.remove('recording-scene');
      const speed = document.querySelector('#speed-select');
      speed.value = s.speed; speed.dispatchEvent(new Event('change'));
      window.dispatchEvent(new Event('resize'));
    }
    if (s.canvas) { s.canvas.width = 0; s.canvas.height = 0; }
    s.chunks = [];
    if (session === s) session = null;
    button.disabled = false;
    button.classList.remove('recording');
    button.textContent = 'Record';
    button.setAttribute('aria-pressed', 'false');
  }

  function finish(s) {
    const error = s.error;
    const blob = new Blob(s.chunks, {type:s.recorder.mimeType});
    const duration = elapsed(s);
    const extension = s.recorder.mimeType.includes('mp4') ? 'mp4' : 'webm';
    cleanup(s);
    if (error) { announce(`Recording interrupted: ${error}. Restore the 3D view and try again.`); return; }
    if (!blob.size) { announce('No video was generated. Please try again shortly.'); return; }
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = `${s.scene}_3640x2048_${Math.round(duration / 1000)}s_${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    announce(`Exported 3640 × 2048 ${extension.toUpperCase()} video (${clock(duration)}). Check your browser downloads.`);
  }

  function stop(error) {
    const s = session;
    if (!s || s.stopping) return;
    s.stopping = true;
    s.error = typeof error === 'string' ? error : null;
    if (s.activeSince !== null) { s.activeMs += performance.now() - s.activeSince; s.activeSince = null; }
    clearInterval(s.timer); s.unsubscribe?.();
    button.disabled = true; button.textContent = 'Saving…';
    if (s.recorder.state !== 'inactive') s.recorder.stop();
    else finish(s);
  }

  function start() {
    if (session) { stop(); return; }
    let s;
    try {
      const view = window.FAR_PAC_ACTIVE_VIEW;
      if (!view || !document.querySelector('#scene-fallback').hidden) throw new Error('Switch to the 3D view before recording.');
      if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('Recording is unavailable in this browser. Use the latest Chrome or Edge.');
      const state = view.getState();
      if (state.renderer.getContext().isContextLost()) throw new Error('The 3D view is unavailable. Restore it and try again.');
      s = {view,state,scene:window.FAR_PAC_SCENE || 'large',chunks:[],activeMs:0,activeSince:null,locked:false,stopping:false};
      s.canvas = document.createElement('canvas');
      s.canvas.width = WIDTH; s.canvas.height = HEIGHT;
      const context = s.canvas.getContext('2d', {alpha:false});
      if (!context) throw new Error('Unable to create the recording canvas. Please try again shortly.');
      // Capture explicitly after rendering, before WebGL discards its buffer.
      s.stream = s.canvas.captureStream(0);
      const track = s.stream.getVideoTracks()[0];
      if (!track.requestFrame) throw new Error('Frame capture is unavailable. Use the latest Chrome or Edge.');
      s.recorder = createRecorder(s.stream);
      s.recorder.ondataavailable = event => { if (event.data?.size) s.chunks.push(event.data); };
      s.recorder.onstop = () => finish(s);
      s.recorder.onerror = event => stop(event.error?.message || 'Encoder error');
      s.container = document.querySelector('#scene-container');
      s.containerStyle = s.container.style.cssText;
      s.pixelRatio = state.renderer.getPixelRatio();
      s.speed = document.querySelector('#speed-select').value;
      s.disabled = [...document.querySelectorAll('#app button, #app select, #app input')]
        .filter(element => element !== button).map(element => [element,element.disabled]);
      session = s;
      // A fixed-size scene is rendered natively; CSS only scales the preview.
      s.fit = () => {
        const panel = document.querySelector('#scene-panel');
        const scale = Math.min(panel.clientWidth / (WIDTH / 2), panel.clientHeight / (HEIGHT / 2));
        s.container.style.cssText = `position:absolute;inset:auto;width:${WIDTH / 2}px;height:${HEIGHT / 2}px;left:50%;top:50%;transform:translate(-50%,-50%) scale(${scale});transform-origin:center;pointer-events:none;`;
      };
      s.fit(); window.addEventListener('resize', s.fit);
      s.locked = true;
      state.renderer.setPixelRatio(2);
      window.dispatchEvent(new Event('resize'));
      const range = document.querySelector('#timeline');
      range.value = '0'; range.dispatchEvent(new Event('input', {bubbles:true}));
      const speed = document.querySelector('#speed-select');
      speed.value = '1'; speed.dispatchEvent(new Event('change'));
      view.setLayout('presentation'); view.setCameraMode('overview');
      document.querySelector('#camera-tour').setAttribute('aria-pressed','false');
      document.querySelector('#layout-mode').innerHTML = '⇄ <span>Original positions</span>';
      if (document.querySelector('#toggle-labels').getAttribute('aria-pressed') !== 'true') document.querySelector('#toggle-labels').click();
      for (const [element] of s.disabled) element.disabled = true;
      document.querySelector('#app').classList.add('recording-scene');
      button.classList.add('recording'); button.setAttribute('aria-pressed','true');
      let nextFrame = 0;
      s.unsubscribe = view.onRendered(() => {
        if (s.recorder.state !== 'recording') return;
        const now = performance.now();
        if (now < nextFrame - 1) return;
        nextFrame = Math.max(nextFrame + 1000 / FPS, now);
        try {
          context.drawImage(state.renderer.domElement,0,0);
          window.FAR_PAC_CAPTURE.drawAnnotations(context,s.container,2);
          track.requestFrame();
        } catch (error) { stop(error.message); }
      });
      s.visibility = () => {
        if (s.stopping) return;
        if (document.hidden && s.recorder.state === 'recording') {
          s.activeMs += performance.now() - s.activeSince; s.activeSince = null;
          s.recorder.pause(); setPlaying(false);
        } else if (!document.hidden && s.recorder.state === 'paused') {
          s.activeSince = performance.now(); s.recorder.resume(); setPlaying(true);
        }
      };
      s.beforeUnload = event => { event.preventDefault(); event.returnValue = ''; };
      document.addEventListener('visibilitychange',s.visibility);
      window.addEventListener('beforeunload',s.beforeUnload);
      s.recorder.start(1000); s.activeSince = performance.now(); setPlaying(true);
      button.textContent = 'Stop 00:00';
      s.timer = setInterval(() => {
        if (state.renderer.getContext().isContextLost() || !document.querySelector('#scene-fallback').hidden) { stop('3D view interrupted'); return; }
        button.textContent = `Stop ${clock(elapsed(s))}`;
        if (Number(range.value) === Number(range.max) && !playing()) stop();
      },200);
      announce('Recording the scene at 2048P. The video downloads when complete; click Stop to save it earlier.');
    } catch (error) {
      if (s) cleanup(s);
      announce(error.message || 'Recording failed. Please try again shortly.');
    }
  }
  button.addEventListener('click',start);
})();
