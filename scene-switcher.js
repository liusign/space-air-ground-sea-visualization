(function () {
  "use strict";
  const select = document.querySelector('#scenario-select');
  const counts = {small: 5, medium: 9, large: 13};
  select.value = window.FAR_PAC_SCENE;
  document.title = 'FAR-PAC · ' + select.selectedOptions[0].textContent;
  select.addEventListener('change', function () {
    if (!Object.prototype.hasOwnProperty.call(counts, select.value)) return;
    const url = new URL(window.location.href);
    url.searchParams.set('scene', select.value);
    // A fresh document resets playback, selection and renderer for this scene.
    window.location.assign(url.href);
  });
  window.addEventListener('pageshow', function () { select.value = window.FAR_PAC_SCENE; });
})();
