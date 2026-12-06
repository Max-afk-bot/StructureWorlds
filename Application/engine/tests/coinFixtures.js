// Browser-only native transport fixture. Never imported by the application.
export async function installNativeCoins(evaluate, balance = 10) {
  await evaluate(`(${function(initial) {
    const state = window.testCoins = {balance:initial,pendingExport:'',pendingSaved:false,walletAvailable:true,
      adState:'ready',adRequested:false,message:'Watch an ad for 10 bonus coins.',reward:10,exportCost:5,showCalls:0,requestCalls:0,finished:'',lastRequest:''};
    const notify = () => window.dispatchEvent(new Event('coinstoreupdated'));
    let activeAd = false;
    const start = () => {
      if (!state.adRequested || !state.open || document.hidden || navigator.onLine === false) return;
      state.adRequested = false; state.showCalls++; activeAd = true; state.adState = 'showing'; notify();
    };
    window.makeTestCoinAdReady = () => { state.adState = 'ready'; if (state.adRequested) start(); else notify(); };
    window.expireTestCoinAdRequest = () => {
      state.adRequested = false; state.adState = 'error'; state.message = 'The ad took too long. Your first 10 coins stay saved.'; notify();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { state.adRequested = false; notify(); } });
    window.completeTestCoinAd = earned => {
      if (!activeAd) return;
      activeAd = false;
      if (earned) state.balance += 10;
      state.adState = 'ready'; notify();
    };
    window.AndroidNative ||= {};
    Object.assign(window.AndroidNative, {
      getCoinStatus: async () => JSON.stringify(state),
      claimFreeCoins: async () => { state.balance += 10; state.freeClaims = (state.freeClaims || 0) + 1; notify(); },
      setCoinStoreOpen: async open => { state.open = open; if (!open) state.adRequested = false; notify(); },
      showCoinReward: async id => {
        state.requestCalls++;
        if (activeAd || state.adRequested || id === state.lastRequest || !state.open) return;
        if (['blocked','offline','browser'].includes(state.adState) || navigator.onLine === false) return;
        state.lastRequest = id; state.adRequested = true;
        if (state.adState === 'ready') start();
        else { if(state.adState!=='preparing')state.adState = 'loading'; notify(); }
      },
      beginCoinExport: async id => {
        if (state.pendingExport === id) return;
        if (state.pendingExport || state.finished === id) throw Error('Export transaction unavailable.');
        if (state.balance < 5) throw Error('You need 5 coins to export. Open Coin Store to earn more.');
        state.balance -= 5; state.pendingExport = id; state.pendingSaved = false; notify();
      },
      finishCoinExport: async (id,saved) => {
        if (state.finished === id) return;
        if (state.pendingExport !== id) throw Error('Export coin reservation is missing.');
        if (!saved && !state.pendingSaved) state.balance += 5;
        state.pendingExport = ''; state.pendingSaved = false; state.finished = id; notify();
      }
    });
    notify();
  }.toString()})(${balance})`);
}
