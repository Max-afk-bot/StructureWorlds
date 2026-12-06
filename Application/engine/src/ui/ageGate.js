import './ageGate.css';
import { AGE_GROUP_KEY, hasAgeAccess, setAgeAccess } from '../age/ageAccess.js';

export function initAgeGate({ onBlocked = null, onAllowed = null } = {}) {
  const gate = document.getElementById('age-access-gate');
  const form = document.getElementById('age-access-form');
  const input = document.getElementById('age-access-input');
  const nativeButton = document.getElementById('age-access-native-btn');
  const status = document.getElementById('age-access-status');
  const startup = document.getElementById('age-startup-status');
  const startupText = document.getElementById('age-startup-message');
  const retry = document.getElementById('age-startup-retry');
  const native = typeof window.AndroidNative?.getAdPrivacyStatus === 'function';
  let resolved = !native;

  function waiting() {
    resolved = false; setAgeAccess('unknown');
    document.documentElement.dataset.ageAccess = 'checking';
    if (gate.open) gate.close();
    startupText.textContent = 'Checking your age…';
    retry.hidden = true; startup.hidden = false;
    onBlocked?.();
    window.dispatchEvent(new CustomEvent('ageaccessupdated', {detail:{allowed:false}}));
    window.updateBackPressState?.();
  }
  function update(group, ageEntryOpen = false) {
    if (native && ageEntryOpen) { waiting(); return; }
    resolved = true; startup.hidden = true;
    const previous = hasAgeAccess();
    const allowed = setAgeAccess(group);
    document.documentElement.dataset.ageAccess = allowed ? 'allowed' : 'blocked';
    if (allowed) {
      if (gate.open) gate.close();
      if (!previous) onAllowed?.();
    } else {
      if (!gate.open) gate.showModal();
      status.textContent = group === 'under13'
        ? 'You must be 13 or older to use StructureWorld.'
        : 'Enter your age to continue.';
      onBlocked?.();
    }
    window.dispatchEvent(new CustomEvent('ageaccessupdated', {detail:{allowed}}));
    window.updateBackPressState?.();
  }
  gate.addEventListener('cancel', event => event.preventDefault());
  form.hidden = native;
  nativeButton.hidden = !native;
  nativeButton.addEventListener('click', async () => {
    waiting();
    try { await window.AndroidNative.chooseAdAgeGroup(); }
    catch { update('unknown'); status.textContent = 'Age entry is unavailable. Reopen the app to retry.'; }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const raw = input.value.trim();
    if (!/^\d{1,3}$/.test(raw) || Number(raw) > 120) {
      status.textContent = 'Enter a whole age from 0 to 120.'; input.focus(); return;
    }
    const age = Number(raw), group = age < 13 ? 'under13' : age < 18 ? 'teen' : 'adult';
    try { localStorage.setItem(AGE_GROUP_KEY, group); } catch { /* This session still retains the reported group. */ }
    input.value = '';
    update(group);
  });
  window.addEventListener('adprivacyupdated', event => update(event.detail?.ageGroup, event.detail?.ageEntryOpen));
  window.addEventListener('adprivacyunavailable', () => {
    if (resolved) return;
    document.documentElement.dataset.ageAccess = 'error';
    startupText.textContent = 'Could not read your saved settings. Retry, or reopen StructureWorld.';
    retry.hidden = false; startup.hidden = false;
  });
  retry.addEventListener('click', () => {
    document.documentElement.dataset.ageAccess = 'checking';
    retry.hidden = true; startupText.textContent = 'Loading your saved settings…';
    window.dispatchEvent(new Event('requestadprivacystatus'));
  });
  let saved = 'unknown';
  if (!native) { try { saved = localStorage.getItem(AGE_GROUP_KEY) || 'unknown'; } catch {} }
  if (native) {
    document.documentElement.dataset.ageAccess = 'checking';
    startup.hidden = false;
    onBlocked?.();
  } else update(saved);
  return { isOpen: () => !resolved || gate.open };
}
