let sequence = 0;

// Ads are optional: never await network/SDK work in the structure export path.
export function beginExportBanner(bridge = globalThis.window?.AndroidNative, document = globalThis.document) {
  const token = `export_${Date.now()}_${++sequence}`;
  let closed = false;
  const available = ['beginExportBanner', 'showExportBanner', 'cancelExportBanner']
    .every(method => typeof bridge?.[method] === 'function');
  const call = method => {
    if (!available) return;
    try { Promise.resolve(bridge[method](token)).catch(() => {}); }
    catch { /* Export/navigation must work even when the native ad connection fails. */ }
  };
  const hidden = () => { if (document?.hidden) cancel(); };
  function cancel() {
    if (closed) return;
    closed = true;
    document?.removeEventListener?.('visibilitychange', hidden);
    call('cancelExportBanner');
  }
  document?.addEventListener?.('visibilitychange', hidden);
  call('beginExportBanner');
  document?.dispatchEvent?.(new Event('exportbannerstarted'));
  return { show() { if (!closed) call('showExportBanner'); }, cancel };
}
