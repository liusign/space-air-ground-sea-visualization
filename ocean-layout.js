// Keep the decorative waterline aligned with the schematic USV layer.
(() => {
  const panel=document.querySelector('#scene-fallback');
  const svg=document.querySelector('#fallback-network');
  function alignOcean(){
    if(panel.hidden) return;
    const matrix=svg.getScreenCTM();
    if(!matrix) return;
    const point=svg.createSVGPoint(); point.x=500; point.y=365;
    const y=point.matrixTransform(matrix).y-panel.getBoundingClientRect().top;
    const height=panel.clientHeight*1.35;
    // The generated backdrop's sea-surface boundary is at 58.4% of image height.
    panel.style.setProperty('--ocean-height',`${height}px`);
    panel.style.setProperty('--ocean-top',`${y-.584*height}px`);
  }
  new ResizeObserver(alignOcean).observe(panel);
  window.addEventListener('resize',alignOcean);
  alignOcean();
})();
