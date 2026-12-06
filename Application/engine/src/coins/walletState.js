export const STARTING_COINS = 10, FREE_COIN_CLAIM = 10, EXPORT_COIN_COST = 5, AD_COIN_REWARD = 10;
const MAX_COINS = 1_000_000_000;
const validToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

export function validateWalletState(state) {
  if (!state || state.version !== 1 || !Number.isInteger(state.balance) || state.balance < 0
      || state.balance > MAX_COINS || typeof state.saved !== 'boolean'
      || !['reward', 'pending', 'finished'].every(key => state[key] === '' || validToken(state[key]))
      || (state.saved && !state.pending)) throw new Error('Coin storage needs recovery.');
  return state;
}
export function newWalletState() {
  return {version:1,balance:STARTING_COINS,reward:'',pending:'',finished:'',saved:false};
}
export function changeExportBalance(state, action, id, saved = false) {
  validateWalletState(state);
  if (action === 'free') {
    if (state.balance > MAX_COINS - FREE_COIN_CLAIM - (state.pending ? EXPORT_COIN_COST : 0))
      throw new Error('Coin balance limit reached.');
    return {...state,balance:state.balance+FREE_COIN_CLAIM};
  }
  if (!validToken(id)) throw new Error('Invalid coin transaction.');
  if (action === 'begin') {
    if (state.pending === id) return state;
    if (state.finished === id) throw new Error('This export transaction is already finished.');
    if (state.pending) throw new Error('Recover the previous export before starting another.');
    if (state.balance < EXPORT_COIN_COST) {
      const error = new Error('You need 5 coins to export. Claim 10 free coins to continue.');
      error.code = 'INSUFFICIENT_COINS'; throw error;
    }
    return {...state,balance:state.balance-EXPORT_COIN_COST,pending:id,saved:false};
  }
  if (action === 'finish') {
    if (state.finished === id) return state;
    if (state.pending !== id) throw new Error('Export coin reservation is missing.');
    return validateWalletState({...state,balance:state.balance+(saved || state.saved ? 0 : EXPORT_COIN_COST),
      pending:'',finished:id,saved:false});
  }
  throw new Error('Unsupported coin transaction.');
}
