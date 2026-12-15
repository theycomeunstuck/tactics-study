'use strict';

(function () {
  var KEY = 'tactics-study-v2-theme';
  var meta = document.querySelector('meta[name="color-scheme"]');
  var mq = window.matchMedia('(prefers-color-scheme: dark)');

  function getStored() {
    try {
      var v = localStorage.getItem(KEY);
      return (v === 'light' || v === 'dark') ? v : null;
    } catch (e) {
      return null;
    }
  }

  function getEffective() {
    return getStored() || (mq.matches ? 'dark' : 'light');
  }

  function apply(choice) {
    if (choice === 'light' || choice === 'dark') {
      meta.content = choice;
      document.documentElement.dataset.theme = choice;
    } else {
      meta.content = 'light dark';
      document.documentElement.removeAttribute('data-theme');
    }
    syncButtons();
  }

  function setChoice(choice) {
    try {
      if (choice === 'light' || choice === 'dark') {
        localStorage.setItem(KEY, choice);
      } else {
        localStorage.removeItem(KEY);
      }
    } catch (e) {}
    apply(choice);
  }

  function toggleTwoState() {
    var target = getEffective() === 'dark' ? 'light' : 'dark';
    var osScheme = mq.matches ? 'dark' : 'light';
    // Если цель совпадает с текущей темой ОС – снимаем явную фиксацию (возврат к «Система»)
    if (target === osScheme) {
      setChoice('system');
    } else {
      setChoice(target);
    }
  }

  function syncButtons() {
    var stored = getStored();
    var eff = getEffective();
    var btn = document.getElementById('btn-theme-toggle');
    if (btn) {
      btn.setAttribute('aria-label', eff === 'dark' ? 'Переключить на светлую тему' : 'Переключить на тёмную тему');
      btn.setAttribute('aria-pressed', eff === 'dark' ? 'true' : 'false');
    }
    document.querySelectorAll('[data-theme-choice]').forEach(function (el) {
      var val = el.getAttribute('data-theme-choice');
      var active = (val === 'system' && !stored) || val === stored;
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (val === 'system') {
        el.textContent = 'Система (' + (mq.matches ? 'тёмная' : 'светлая') + ')';
      }
    });
  }

  window.addEventListener('DOMContentLoaded', function () {
    syncButtons();
    var toggleBtn = document.getElementById('btn-theme-toggle');
    if (toggleBtn) toggleBtn.addEventListener('click', toggleTwoState);
    document.querySelectorAll('[data-theme-choice]').forEach(function (el) {
      el.addEventListener('click', function () {
        setChoice(el.getAttribute('data-theme-choice'));
      });
    });
  });

  if (mq.addEventListener) {
    mq.addEventListener('change', syncButtons);
  }

  window.addEventListener('storage', function (ev) {
    if (ev.key === KEY) apply(getStored());
  });

  window.__tacticsTheme = { getStored: getStored, setChoice: setChoice, getEffective: getEffective };
})();
