import { subscribeCoins, claimFreeCoins, requestCoinReward } from '../coins/coinWallet.js';
import { hasAgeAccess } from '../age/ageAccess.js';

// The clearly labelled button is the opt-in; save the base credit before requesting an ad.
export function bindCoinActions(root, onState = () => {}) {
  const button = root.querySelector('[data-get-coins]');
  const hint = root.querySelector('[data-coin-status]');
  let state, busy = false, result = '';
  function render(value) {
    state = value;
    button.disabled = busy || !value.walletAvailable || !!value.adRequested || ['showing','crediting'].includes(value.adState);
    hint.textContent = busy ? 'Preparing your reward…'
      : value.adRequested ? (value.adState === 'preparing' ? 'Preparing ads and privacy settings… Close this menu to cancel.' : 'Loading your ad… Close this menu to cancel.')
      : value.adState === 'showing' ? 'Complete the ad to receive 20 coins total.'
      : value.adState === 'crediting' ? 'Saving your reward…'
      : result ? result + (['error','offline','blocked'].includes(value.adState) && value.message ? ` ${value.message}` : '')
      : 'Complete the ad to receive 20 coins total.';
    onState(value);
  }
  subscribeCoins(render);
  button.addEventListener('click', async () => {
    if (button.disabled || busy) return;
    busy = true; render(state);
    let saved = false;
    try {
      await claimFreeCoins();
      saved = true;
      result = 'Coins added. Your balance is shown above.';
      if (root.open && !document.hidden && hasAgeAccess() && navigator.onLine !== false
          && !['browser','offline'].includes(state.adState)) {
        await requestCoinReward();
      } else {
        result = '10 coins added. No ad is available right now.';
      }
    } catch (error) { result = (saved ? '10 coins added. ' : '') + error.message; }
    finally { busy = false; render(state); }
  });
}
