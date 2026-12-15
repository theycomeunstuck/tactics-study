'use strict';

(() => {
  const key = 'tactics-study-theme';
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let override;
  let toggle;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'dark' || saved === 'light') override = saved;
  } catch {
    // The theme can still change for this visit.
  }

  function applyTheme() {
    const theme = override ?? (systemTheme.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(theme === 'dark'));
      toggle.firstElementChild.textContent = theme === 'dark' ? '☼' : '☾';
    }
    const color = document.querySelector('meta[name="theme-color"]');
    if (color) color.content = theme === 'dark' ? '#0f141b' : '#f7f8f2';
  }

  applyTheme();
  systemTheme.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.querySelector('.theme-toggle');
    applyTheme();
    toggle.addEventListener('click', () => {
      override = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, override); } catch { /* Visit-only choice. */ }
      applyTheme();
    });
  });
})();
