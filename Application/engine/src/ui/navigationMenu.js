/**
 * =========================================================================================
 * StructureWorld - Side Drawer Navigation Menu
 * 
 * Developer: Manish aka Max
 * Manages hamburger menu, drawer sliding, active view navigation, and backdrop.
 * =========================================================================================
 */

export function initNavigationMenu({ onSelectView, onBeforeOpen = null }) {
  const hamburgerBtn = document.getElementById('hamburger-btn');
  const closeMenuBtn = document.getElementById('close-menu-btn');
  const sideMenu = document.getElementById('side-menu');
  const menuBackdrop = document.getElementById('menu-backdrop');
  const menuItems = document.querySelectorAll('.menu-item');

  function openMenu(e) {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }
    if (typeof onBeforeOpen === 'function') {
      onBeforeOpen();
    }
    if (sideMenu && menuBackdrop) {
      sideMenu.classList.add('open');
      menuBackdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeMenu(e) {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }
    if (sideMenu && menuBackdrop) {
      sideMenu.classList.remove('open');
      menuBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (hamburgerBtn) hamburgerBtn.addEventListener('click', openMenu);
  if (closeMenuBtn) closeMenuBtn.addEventListener('click', closeMenu);
  if (menuBackdrop) menuBackdrop.addEventListener('click', closeMenu);

  function setActiveItem(viewName) {
    menuItems.forEach((item) => {
      const v = item.getAttribute('data-view');
      if (v === viewName) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });
  }

  menuItems.forEach((item) => {
    item.addEventListener('click', () => {
      const viewName = item.getAttribute('data-view');
      setActiveItem(viewName);
      closeMenu();

      if (typeof onSelectView === 'function') {
        onSelectView(viewName);
      }
    });
  });

  return {
    openMenu,
    closeMenu,
    setActiveItem,
    isOpen: () => sideMenu ? sideMenu.classList.contains('open') : false
  };
}
