import { getNativeTutorialPlayerBaseUrl } from '../bridge/androidBridge.js';
import { hasAgeAccess } from '../age/ageAccess.js';

export async function initTutorialVideos() {
  const frames = [...document.querySelectorAll('.tutorial-iframe[data-video-id]')];
  const baseUrl = await getNativeTutorialPlayerBaseUrl() || new URL('tutorial-player.html', document.baseURI).href;

  function updatePlayers() {
    for (const frame of frames) {
      const page = frame.closest('.page-view');
      const modal = frame.closest('.modal-box');
      const visible = hasAgeAccess() && !document.hidden && (!page || page.classList.contains('active')) &&
        (!modal || modal.classList.contains('open')) && frame.getClientRects().length > 0;
      if (visible && !frame.hasAttribute('src')) {
        const url = new URL(baseUrl);
        url.searchParams.set('video', frame.dataset.videoId);
        if (frame.dataset.videoSi) url.searchParams.set('si', frame.dataset.videoSi);
        frame.src = url.href;
      } else if (!visible && frame.hasAttribute('src')) {
        // Destroy hidden players so sound, decoding and network activity stop together.
        frame.removeAttribute('src');
      }
    }
  }

  const observer = new MutationObserver(updatePlayers);
  for (const target of document.querySelectorAll('#view-tutorials, #grant-access-modal, #grant-view-video')) {
    observer.observe(target, { attributes: true, attributeFilter: ['class', 'style'] });
  }
  document.addEventListener('visibilitychange', updatePlayers);
  window.addEventListener('ageaccessupdated', updatePlayers);
  updatePlayers();
}
