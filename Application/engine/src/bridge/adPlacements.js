// Native ads may occupy only a fully visible, unobstructed reserved container.
export function visibleAdRect(element, page = document, width = innerWidth, height = innerHeight, onAnimation = null) {
  if (!element || page.hidden || (page.fullscreenElement && !page.fullscreenElement.contains(element))) return null;
  const r = element.getBoundingClientRect();
  if (![r.x, r.y, r.width, r.height].every(Number.isFinite) || r.width <= 0 || r.height <= 0
      || r.x < 0 || r.y < 0 || r.right > width || r.bottom > height) return null;
  for (let parent = element; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.visibility !== 'visible') return null;
    for (const animation of parent.getAnimations?.() || []) {
      if (animation.playState === 'running') { onAnimation?.(animation); return null; }
    }
    if (Number(style.opacity) < 1) return null;
  }
  for (const [x, y] of [[r.x + 1, r.y + 1], [r.right - 1, r.y + 1],
    [r.x + 1, r.bottom - 1], [r.right - 1, r.bottom - 1], [r.x + r.width / 2, r.y + r.height / 2]]) {
    if (!element.contains(page.elementFromPoint(x, y))) return null;
  }
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

export function bannerPlacementAllowed(ageGroup, placement) {
  if (!['teen', 'adult'].includes(ageGroup)) return false;
  if (placement === 'footer' || placement === 'export') return true;
  return ageGroup !== 'under13' && (placement === 'drawer' || placement === 'pause');
}

export function initAdPlacements() {
  const menu = document.getElementById('menu-banner-slot');
  const exported = document.getElementById('export-banner-slot');
  const drawer = document.getElementById('side-menu');
  const drawerPanel = document.getElementById('drawer-ad-panel');
  const drawerSlot = document.getElementById('drawer-banner-slot');
  const pause = document.getElementById('game-pause-menu');
  const pausePanel = document.getElementById('pause-ad-panel');
  const pauseSlot = document.getElementById('pause-banner-slot');
  let ageGroup = 'unknown', menuDismissed = false, exportDismissed = false;
  document.documentElement.dataset.nativeAds = 'off';
  let pending = false, previous = '';
  const watchedAnimations = new WeakSet();
  function afterAnimation(animation) {
    if (watchedAnimations.has(animation)) return;
    watchedAnimations.add(animation);
    animation.finished.then(schedule, schedule);
  }
  function drawerHasRoom() {
    const nav = drawer.querySelector('.side-menu-nav');
    const items = [...nav.querySelectorAll('.menu-item')];
    const number = (style, name) => parseFloat(style[name]) || 0;
    const verticalSpace = style => ['paddingTop', 'paddingBottom', 'borderTopWidth',
      'borderBottomWidth', 'marginTop', 'marginBottom'].reduce((sum, name) => sum + number(style, name), 0);
    const navStyle = getComputedStyle(nav);
    const navigationHeight = items.reduce((sum, item) => sum + item.offsetHeight, 0)
      + verticalSpace(navStyle) + number(navStyle, 'rowGap') * Math.max(0, items.length - 1);
    const fixedHeight = [...drawer.children].filter(child => child !== nav && child !== drawerPanel)
      .reduce((sum, child) => sum + child.offsetHeight
        + number(getComputedStyle(child), 'marginTop') + number(getComputedStyle(child), 'marginBottom'), 0);
    const panelStyle = getComputedStyle(drawerPanel);
    const panelHeight = 250 + 44
      + number(panelStyle, 'rowGap') + verticalSpace(panelStyle);
    return drawer.clientWidth >= 300 && drawer.clientHeight >= navigationHeight + fixedHeight + panelHeight;
  }
  function pauseHasRoom() {
    const card = pause.querySelector('.game-pause-card');
    const style = getComputedStyle(pause);
    const width = pause.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = pause.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    // Preserve the existing menu width and keep every action visible beside the rectangle.
    return matchMedia('(orientation: landscape)').matches
      && width >= card.offsetWidth + 330 + parseFloat(style.columnGap)
      && height >= Math.max(card.offsetHeight, 332) && card.scrollHeight <= card.clientHeight;
  }
  function update() {
    pending = false;
    const bridge = window.AndroidNative;
    if (typeof bridge?.setBannerPlacements !== 'function') return;
    const eligible = document.documentElement.dataset.nativeAds === 'eligible';
    const game = document.getElementById('game-container');
    const inGame = game && game.style.display !== 'none';
    for (const animation of drawer.getAnimations()) {
      if (animation.playState === 'running') afterAnimation(animation);
    }
    // Keep the footer hidden throughout both opening and closing the drawer.
    const drawerVisible = drawer.classList.contains('open') || getComputedStyle(drawer).visibility !== 'hidden';
    const footer = menu.closest('.ad-box'), exportPanel = exported.closest('.export-ad-panel');
    if (footer.hidden !== menuDismissed) footer.hidden = menuDismissed;
    if (exportPanel.hidden !== exportDismissed) exportPanel.hidden = exportDismissed;
    const showDrawerAd = !menuDismissed && bannerPlacementAllowed(ageGroup, 'drawer') && !inGame
      && drawer.classList.contains('open') && drawerHasRoom();
    if (drawerPanel.hidden === showDrawerAd) drawerPanel.hidden = !showDrawerAd;
    const pauseVisible = inGame && pause.style.display !== 'none';
    const showPauseAd = !menuDismissed && bannerPlacementAllowed(ageGroup, 'pause') && pauseVisible && pauseHasRoom();
    if (pausePanel.hidden === showPauseAd) pausePanel.hidden = !showPauseAd;
    const menuKind = pauseVisible ? 'pause' : drawerVisible ? 'drawer' : 'footer';
    document.documentElement.dataset.menuAdLocation = menuKind;
    const menuSlot = inGame ? pauseSlot : drawerVisible ? drawerSlot : menu;
    const payload = JSON.stringify({ width: innerWidth, height: innerHeight,
      menuKind,
      menu: !menuDismissed && bannerPlacementAllowed(ageGroup, menuKind) && (!inGame || pauseVisible) ? visibleAdRect(menuSlot,
        document, innerWidth, innerHeight, afterAnimation) : null,
      export: !exportDismissed && eligible ? visibleAdRect(exported, document, innerWidth, innerHeight, afterAnimation) : null });
    if (payload === previous) return;
    previous = payload;
    // Visibility changes must not wait for a previous native acknowledgment.
    try { Promise.resolve(bridge.setBannerPlacements(payload)).catch(() => { previous = ''; }); }
    catch { previous = ''; }
  }
  function schedule() {
    if (!pending) { pending = true; requestAnimationFrame(update); }
  }
  for (const button of document.querySelectorAll('[data-dismiss-banner]')) {
    button.addEventListener('click', () => {
      if (button.dataset.dismissBanner === 'menu') menuDismissed = true;
      else exportDismissed = true;
      update();
    });
  }
  document.addEventListener('exportbannerstarted', () => { exportDismissed = false; update(); });
  window.addEventListener('adprivacyupdated', event => {
    ageGroup = event.detail?.ageGroup;
    document.documentElement.dataset.nativeAds = bannerPlacementAllowed(ageGroup, 'footer') ? 'eligible' : 'off';
    previous = ''; schedule();
  });
  window.addEventListener('nativebannersize', event => {
    const height = Number(event.detail?.height);
    if (Number.isFinite(height) && height >= 32 && height <= 150
        && menu.style.height !== `${height}px`) menu.style.height = `${height}px`;
    schedule();
  });
  for (const name of ['resize', 'orientationchange', 'pageshow']) window.addEventListener(name, () => { previous = ''; schedule(); });
  for (const name of ['scroll', 'animationend', 'transitionend', 'fullscreenchange']) document.addEventListener(name, schedule, true);
  document.addEventListener('visibilitychange', () => { previous = ''; update(); });
  window.visualViewport?.addEventListener('resize', schedule);
  new MutationObserver(records => {
    // FPS/coordinate text changes do not move banner containers.
    if (records.some(record => record.type === 'attributes'
        || [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1))) schedule();
  }).observe(document.body, { subtree: true, childList: true,
    attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  const observer = new ResizeObserver(schedule);
  for (const element of [menu, exported, drawer, drawer.querySelector('.side-menu-header'),
    drawer.querySelector('.side-menu-nav'), drawer.querySelector('.side-menu-footer'),
    pause, pause.querySelector('.game-pause-card'), pause.querySelector('.pause-menu-body'),
    document.documentElement, document.querySelector('.export-result-card')]) {
    if (element) observer.observe(element);
  }
  schedule();
}
