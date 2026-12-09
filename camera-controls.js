// Collapsible controls stay independent of playback and camera state.
(function () {
  const toolbar=document.querySelector('#coastal-camera-controls');
  const content=document.querySelector('#camera-controls-content');
  const toggle=document.querySelector('#camera-controls-toggle');
  function setCollapsed(collapsed) {
    toolbar.classList.toggle('collapsed',collapsed);
    content.hidden=collapsed;
    toggle.setAttribute('aria-expanded',String(!collapsed));
    toggle.setAttribute('aria-label',collapsed?'Expand camera controls':'Collapse camera controls');
    toggle.title=(collapsed?'Expand camera controls':'Collapse camera controls')+' (H)';
    toggle.textContent=collapsed?'☰':'‹';
    // Do not keep invisible controls focused while recording a clean scene.
    if(collapsed&&toolbar.contains(document.activeElement))document.activeElement.blur();
  }
  toggle.addEventListener('click',function(){setCollapsed(!toolbar.classList.contains('collapsed'));});
  document.addEventListener('keydown',function(event){
    if(event.repeat||event.ctrlKey||event.metaKey||event.altKey||event.key.toLowerCase()!=='h'||toolbar.hidden)return;
    if(event.target.matches('input,textarea,select,[contenteditable="true"]'))return;
    event.preventDefault();
    const collapsed=!toolbar.classList.contains('collapsed');setCollapsed(collapsed);
    if(!collapsed)toggle.focus();
  });
  window.FAR_PAC_CAMERA_CONTROLS={setCollapsed};
  setCollapsed(false);
})();
