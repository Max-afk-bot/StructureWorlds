import { hasAgeAccess } from '../age/ageAccess.js';
import { setCoinStoreOpen } from '../coins/coinWallet.js';
import { bindCoinActions } from './coinActions.js';

export function initExportCoinMenu({ onExport, canOpen }) {
  const dialog = document.getElementById('export-coin-menu');
  const exportButton = document.getElementById('confirm-coin-export-btn');
  const balance = document.getElementById('export-coin-balance');
  const status = document.getElementById('export-coin-status');
  let opener = null, active = false;
  bindCoinActions(dialog, value => {
    balance.textContent = value.balance === null ? '…' : value.balance.toLocaleString();
    exportButton.disabled = !value.walletAvailable || value.balance < 5 || !!value.pendingExport;
    status.textContent = !value.walletAvailable ? 'Opening coin storage…'
      : value.balance < 5 ? 'You need 5 coins to export. Watching an ad is optional.'
      : 'Export costs 5 coins. Your selection stays unchanged.';
  });
  function finishClose() {
    if (!active) return;
    active = false;
    setCoinStoreOpen(false).catch(() => {});
    if (opener?.isConnected) opener.focus({preventScroll:true});
    opener = null;
    window.updateBackPressState?.();
  }
  function close() {
    if (dialog.open) dialog.close();
    finishClose();
  }
  function open() {
    if (dialog.open || !hasAgeAccess() || !canOpen()) return;
    opener = document.activeElement;
    active = true; dialog.showModal();
    dialog.scrollTop = 0;
    setCoinStoreOpen(true).catch(error => { status.textContent = error.message; });
    window.updateBackPressState?.();
  }
  document.getElementById('close-export-coin-menu-btn').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => { if (!dialog.open) finishClose(); });
  exportButton.addEventListener('click', () => {
    if (exportButton.disabled || !canOpen()) return;
    close(); onExport();
  });
  window.addEventListener('ageaccessupdated', event => { if (!event.detail?.allowed) close(); });
  return {open,close,isOpen:() => dialog.open};
}
