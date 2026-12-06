import '../bridge/nativeChannel.js';
import { showMinecraftToast } from './toastManager.js';

export function initAdPrivacyUI() {
  const section = document.getElementById('advertising-privacy-section');
  const status = document.getElementById('ad-age-group-status');
  const ageButton = document.getElementById('choose-ad-age-group-btn');
  const privacyButton = document.getElementById('ad-privacy-options-btn');
  const labels = { unknown: 'Not selected — app access blocked', off: 'Not selected — app access blocked',
    under13: 'Under 13 — app access blocked', teen: '13–17 — restricted ads', adult: '18+' };
  let request = 0;
  async function refresh() {
    const bridge = window.AndroidNative;
    if (!section || typeof bridge?.getAdPrivacyStatus !== 'function') return;
    const version = ++request;
    try {
      const result = JSON.parse(await bridge.getAdPrivacyStatus());
      if (version !== request) return;
      if (!Object.prototype.hasOwnProperty.call(labels, result.ageGroup)) throw new Error('Invalid saved age group.');
      window.dispatchEvent(new CustomEvent('adprivacyupdated', { detail: result }));
      section.hidden = false;
      status.textContent = labels[result.ageGroup] || labels.unknown;
      privacyButton.hidden = !result.privacyOptionsRequired;
    } catch {
      if (version === request) window.dispatchEvent(new Event('adprivacyunavailable'));
    }
  }
  async function open(method) {
    try { await window.AndroidNative[method](); }
    catch { showMinecraftToast('Ad options unavailable', 'Try opening these settings again.', '⚠️'); }
  }
  ageButton?.addEventListener('click', () => open('chooseAdAgeGroup'));
  privacyButton?.addEventListener('click', () => open('showAdPrivacyOptions'));
  window.addEventListener('adprivacystatuschanged', refresh);
  window.addEventListener('requestadprivacystatus', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  const settings = document.getElementById('view-settings');
  if (settings) new MutationObserver(() => {
    if (settings.classList.contains('active')) refresh();
  }).observe(settings, { attributes: true, attributeFilter: ['class'] });
  refresh();
}
