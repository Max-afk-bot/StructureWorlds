import './legalInfo.css';
import { hasAgeAccess } from '../age/ageAccess.js';
import { showMinecraftToast } from './toastManager.js';

const REVISION = '2026-12-06.1';
const KEY = 'structureworld_privacy_revision_seen';

export function initLegalInfo({ openPolicy }) {
  const update = document.getElementById('privacy-update-dialog');
  const notices = document.getElementById('third-party-notices-dialog');
  const content = document.getElementById('third-party-notices-content');
  let seen = false, timer;
  function remember() {
    seen = true;
    try { localStorage.setItem(KEY, REVISION); } catch { /* Retain this session's notification state. */ }
  }
  try {
    seen = localStorage.getItem(KEY) === REVISION;
    // New users receive the current policy; this notification concerns updates to existing installs.
    if (localStorage.getItem('structureworld_support_notice_seen') !== 'true') remember();
  } catch { /* A failed read must not prevent access to the policy. */ }
  function closeUpdate() { remember(); update.close(); window.updateBackPressState?.(); }
  function maybeNotify() {
    if (seen || update.open || document.hidden || !hasAgeAccess()
        || document.querySelector('dialog[open], .modal-backdrop.open')
        || document.getElementById('game-container').style.display !== 'none') return;
    update.showModal(); window.updateBackPressState?.();
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(maybeNotify, 150); }
  document.getElementById('privacy-update-continue-btn').addEventListener('click', closeUpdate);
  document.getElementById('privacy-update-review-btn').addEventListener('click', () => { closeUpdate(); openPolicy(); });
  update.addEventListener('cancel', event => { event.preventDefault(); closeUpdate(); });
  document.getElementById('open-third-party-notices-btn').addEventListener('click', async () => {
    try {
      const { default: text } = await import('../legal/third-party-notices.txt?raw');
      if (!hasAgeAccess() || document.hidden || !document.getElementById('view-settings').classList.contains('active')) return;
      content.textContent = text; notices.showModal(); window.updateBackPressState?.();
    } catch { showMinecraftToast('Notices unavailable', 'Reopen the app and try again.', '⚠️'); }
  });
  document.getElementById('close-third-party-notices-btn').addEventListener('click', () => notices.close());
  notices.addEventListener('close', () => { window.updateBackPressState?.(); schedule(); });
  window.addEventListener('ageaccessupdated', event => {
    if (event.detail?.allowed) schedule();
    else { if (update.open) update.close(); if (notices.open) notices.close(); }
  });
  document.addEventListener('visibilitychange', schedule);
  const observer = new MutationObserver(schedule);
  for (const element of document.querySelectorAll('.modal-backdrop, dialog, #game-container'))
    observer.observe(element, { attributes: true, attributeFilter: ['class', 'open', 'style'] });
  schedule();
  return {
    isOpen: () => update.open || notices.open,
    close: () => { if (update.open) closeUpdate(); if (notices.open) notices.close(); }
  };
}
