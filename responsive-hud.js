// ===============================================================================================================
// responsive-hud.js — Shared Touch HUD Toggle ([H] Equivalent) & Mobile Minimal Dock "More" Sheet
// ===============================================================================================================

const EYE_OPEN_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_CLOSED_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

function initResponsiveHud() {
  // 1. Touch-friendly HUD visibility toggle replacing [H]
  let toggleBtn = document.getElementById('btn-hud-toggle');
  if (!toggleBtn) {
    toggleBtn = document.createElement('button');
    toggleBtn.id = 'btn-hud-toggle';
    toggleBtn.type = 'button';
    toggleBtn.className = 'hud-toggle-btn';
    document.body.appendChild(toggleBtn);
  }

  let fsLinkedToHud = false;

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function enterFullscreenForHud() {
    const root = document.documentElement;
    const req = root?.requestFullscreen || root?.webkitRequestFullscreen;
    if (!req || getFullscreenElement()) return;
    try {
      const p = req.call(root);
      if (p && typeof p.then === 'function') {
        p.then(() => { fsLinkedToHud = true; }).catch(() => { fsLinkedToHud = false; });
      } else {
        fsLinkedToHud = true;
      }
    } catch {
      fsLinkedToHud = false;
    }
  }

  function exitFullscreenForHud() {
    fsLinkedToHud = false;
    const fsEl = getFullscreenElement();
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (!fsEl || !exit) return;
    try {
      const p = exit.call(document);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  function syncHudToggleUI() {
    const hidden = document.body.classList.contains('hud-hidden');
    toggleBtn.innerHTML = hidden ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
    toggleBtn.title = hidden ? '退出全屏并显示界面 (H)' : '隐藏界面并全屏展示 (H)';
    toggleBtn.setAttribute('aria-label', hidden ? '退出全屏并显示界面' : '隐藏界面并全屏展示');
    toggleBtn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    if (hidden) closeMorePopover();
  }

  function toggleHudHidden(forceHidden) {
    const next = typeof forceHidden === 'boolean'
      ? forceHidden
      : !document.body.classList.contains('hud-hidden');
    document.body.classList.toggle('hud-hidden', next);
    if (next) {
      enterFullscreenForHud();
    } else {
      exitFullscreenForHud();
    }
    syncHudToggleUI();
  }

  const onFsChange = () => {
    if (!getFullscreenElement() && fsLinkedToHud) {
      fsLinkedToHud = false;
      if (document.body.classList.contains('hud-hidden')) {
        document.body.classList.remove('hud-hidden');
        syncHudToggleUI();
      }
    }
  };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleHudHidden();
  });

  window.addEventListener('keydown', (e) => {
    if ((e.key === 'h' || e.key === 'H') && e.target?.tagName !== 'INPUT' && e.target?.tagName !== 'TEXTAREA') {
      toggleHudHidden();
    }
  });

  syncHudToggleUI();

  // 2. Mobile minimal core dock + collapsible "More" popover
  const dock = document.querySelector('.hud-dock');
  if (!dock) return;

  const secondaryItems = Array.from(dock.querySelectorAll('[data-mobile-secondary]'));
  if (!secondaryItems.length) return;

  // Record exact desktop position placeholders so resizing back >780px restores exact button order
  const placeholders = secondaryItems.map((item) => {
    const marker = document.createComment('hud-slot');
    dock.insertBefore(marker, item);
    return { item, marker };
  });

  const moreBtn = document.createElement('button');
  moreBtn.id = 'btn-hud-more';
  moreBtn.type = 'button';
  moreBtn.className = 'hud-btn hud-more-btn';
  moreBtn.textContent = '⋯ 更多';
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.setAttribute('aria-controls', 'hud-more-popover');
  dock.appendChild(moreBtn);

  const popover = document.createElement('div');
  popover.id = 'hud-more-popover';
  popover.className = 'hud-more-popover';
  popover.setAttribute('role', 'region');
  popover.setAttribute('aria-label', '更多控制选项');
  document.body.appendChild(popover);

  function closeMorePopover() {
    popover.classList.remove('open');
    moreBtn.classList.remove('open');
    moreBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleMorePopover(force) {
    const next = typeof force === 'boolean' ? force : !popover.classList.contains('open');
    popover.classList.toggle('open', next);
    moreBtn.classList.toggle('open', next);
    moreBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    if (next) {
      // Avoid overlapping the gesture bottom sheet on mobile
      const drawer = document.getElementById('gesture-drawer');
      if (drawer?.classList.contains('open')) {
        document.getElementById('btn-drawer-close')?.click();
      }
    }
  }

  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMorePopover();
  });

  document.getElementById('btn-gesture-panel')?.addEventListener('click', () => {
    closeMorePopover();
  });

  document.addEventListener('pointerdown', (e) => {
    if (!popover.classList.contains('open')) return;
    if (popover.contains(e.target) || moreBtn.contains(e.target)) return;
    closeMorePopover();
  });

  const mql = window.matchMedia('(max-width: 780px)');
  function applyResponsiveDock(isMobile) {
    if (isMobile) {
      for (const { item } of placeholders) {
        popover.appendChild(item);
      }
    } else {
      closeMorePopover();
      for (const { item, marker } of placeholders) {
        dock.insertBefore(item, marker);
      }
    }
  }

  applyResponsiveDock(mql.matches);
  mql.addEventListener('change', (e) => applyResponsiveDock(e.matches));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initResponsiveHud);
} else {
  initResponsiveHud();
}
