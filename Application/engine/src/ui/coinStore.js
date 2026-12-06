import './coinStore.css';
import { initCoins, setCoinStoreOpen, refreshCoins } from '../coins/coinWallet.js';
import { hasAgeAccess } from '../age/ageAccess.js';
import { bindCoinActions } from './coinActions.js';

export function initCoinStore({ onOpen = null } = {}) {
  const modal = document.getElementById('coin-store-modal');
  let afterClose = null;
  let active = false;
  let opener = null;
  const hint = modal.querySelector('[data-coin-status]');

  function render(value) {
    const balance = value.balance === null ? '…' : value.balance.toLocaleString();
    const compact = value.balance >= 1_000_000_000 ? '1B'
      : value.balance >= 1_000_000 ? `${Math.floor(value.balance / 100_000) / 10}M`
      : value.balance >= 10_000 ? `${Math.floor(value.balance / 100) / 10}K` : balance;
    for (const element of document.querySelectorAll('[data-coin-count]'))
      element.textContent = element.closest('.coin-wallet-total') ? balance : compact;
    document.querySelector('.coin-wallet-total').classList.toggle('coin-wallet-total-long', balance.length > 9);
    document.querySelector('.coin-store-header-balance').setAttribute('aria-label', `${balance} coins`);
    for (const button of document.querySelectorAll('[data-open-coin-store]'))
      button.setAttribute('aria-label', `${balance} coins. Open Coin Store`);
    document.querySelector('.coin-wallet-total').setAttribute('aria-label', `${balance} coins`);
  }
  bindCoinActions(modal, render);
  initCoins().catch(() => {});

  function finishClose() {
    if (!active) return;
    active = false;
    const callback = afterClose;
    const target = opener;
    afterClose = null;
    opener = null;
    callback?.();
    setCoinStoreOpen(false).catch(() => {});
    if (target?.isConnected) target.focus({ preventScroll: true });
    window.updateBackPressState?.();
  }

  function close() {
    if (!modal.open) return;
    modal.close();
    finishClose();
  }

  function open(event) {
    if (modal.open || !hasAgeAccess()) return;
    opener = event?.currentTarget || document.activeElement;
    modal.showModal();
    modal.querySelector('.coin-store-scroll').scrollTop = 0;
    afterClose = onOpen?.() || null;
    active = true;
    window.updateBackPressState?.();
    setCoinStoreOpen(true).catch(error => { hint.textContent = error.message; });
  }

  for (const button of document.querySelectorAll('[data-open-coin-store]')) {
    button.addEventListener('click', open);
  }
  document.getElementById('close-coin-store-btn').addEventListener('click', close);
  modal.addEventListener('cancel', event => { event.preventDefault(); close(); });
  modal.addEventListener('close', () => { if (!modal.open) finishClose(); });
  window.addEventListener('opencoinstore', () => open());
  window.addEventListener('focus', () => { if (modal.open) refreshCoins().catch(() => {}); });
  return { open, close, isOpen: () => modal.open };
}
