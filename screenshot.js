(function () {
  'use strict';
  const button = document.querySelector('#capture-jpg');
  const notice = document.createElement('div');
  notice.id = 'capture-notice';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  document.body.appendChild(notice);
  let noticeTimer;
  function announce(message) {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    notice.hidden = false;
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 5000);
  }

  function drawAnnotations(context, container, scale) {
    const overlay = container.querySelector('.scene-annotations');
    if (!overlay || overlay.hidden) return;
    context.save();
    context.scale(scale, scale);
    // Draw vector lines at export resolution, including their white halo.
    for (const group of overlay.querySelectorAll('.scene-link-overlay > g')) {
      if (getComputedStyle(group).display === 'none') continue;
      for (const line of group.querySelectorAll('line')) {
        const number = key => Number(line.getAttribute(key));
        context.beginPath();
        context.moveTo(number('x1'), number('y1'));
        context.lineTo(number('x2'), number('y2'));
        context.strokeStyle = line.getAttribute('stroke');
        context.globalAlpha = Number(line.getAttribute('stroke-opacity') || 1);
        context.lineWidth = number('stroke-width') || 1;
        context.lineCap = line.getAttribute('stroke-linecap') || 'butt';
        context.setLineDash((line.getAttribute('stroke-dasharray') || '').split(/[ ,]+/).map(Number).filter(n => n > 0));
        context.stroke();
      }
    }
    context.globalAlpha = 1;
    context.setLineDash([]);
    for (const label of overlay.querySelectorAll('.scene-node-label')) {
      const style = getComputedStyle(label);
      if (label.hidden || style.display === 'none' || style.visibility === 'hidden') continue;
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.lineJoin = 'round';
      context.lineWidth = 3;
      context.strokeStyle = '#f6fbf7';
      context.fillStyle = style.color;
      const x = parseFloat(label.style.left);
      const y = parseFloat(label.style.top) - label.offsetHeight / 2;
      context.strokeText(label.textContent, x, y);
      context.fillText(label.textContent, x, y);
    }
    context.restore();
  }

  window.FAR_PAC_CAPTURE = {drawAnnotations, announce};

  function capture() {
    const view = window.FAR_PAC_ACTIVE_VIEW;
    if (!view || !document.querySelector('#scene-fallback').hidden) {
      throw new Error('Switch to the 3D view before saving a 4K screenshot.');
    }
    const {renderer, scene, camera} = view.getState();
    if (renderer.getContext().isContextLost()) throw new Error('The 3D view is unavailable. Restore it and try again.');
    const container = document.querySelector('#scene-container');
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) throw new Error('The scene is not ready. Please try again shortly.');
    const scale = 3840 / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the screenshot. Reopen the page and try again.');
    const size = renderer.getSize(new window.FAR_PAC_3D.THREE.Vector2());
    const ratio = renderer.getPixelRatio();
    // This synchronous block snapshots one animation frame. Restore the live
    // renderer before JPEG encoding so playback and camera settings continue.
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(canvas.width, canvas.height, false);
      renderer.render(scene, camera);
      context.drawImage(renderer.domElement, 0, 0);
    } finally {
      renderer.setPixelRatio(ratio);
      renderer.setSize(size.x, size.y, false);
      renderer.render(scene, camera);
    }
    drawAnnotations(context, container, scale);
    return canvas;
  }

  button.addEventListener('click', async function () {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Saving…';
    let canvas;
    try {
      const scene = window.FAR_PAC_SCENE || 'large';
      const slot = String(Number(document.querySelector('#timeline').value) + 1).padStart(3, '0');
      canvas = capture();
      const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('JPG encoding failed. Please try again.')), 'image/jpeg', 0.98));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${scene}_slot-${slot}_${canvas.width}x${canvas.height}_${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      announce(`Exported ${canvas.width} × ${canvas.height} JPG. Check your browser downloads.`);
    } catch (error) {
      announce(error.message || 'Screenshot failed. Please try again shortly.');
    } finally {
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      button.disabled = false;
      button.textContent = 'Screenshot';
    }
  });
})();
