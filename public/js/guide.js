(function () {
  'use strict';

  const root = document.getElementById('guide-content-root');
  const buttons = document.querySelectorAll('.guide-lang-btn');
  const panels = document.querySelectorAll('[data-guide-panel]');

  if (!root || buttons.length === 0 || panels.length === 0) return;

  function setLanguage(lang) {
    root.setAttribute('dir', lang === 'ur' ? 'rtl' : 'ltr');

    panels.forEach(function (panel) {
      const panelLang = panel.getAttribute('data-guide-panel');
      panel.classList.toggle('hidden', panelLang !== lang);
    });

    buttons.forEach(function (btn) {
      const active = btn.getAttribute('data-guide-lang') === lang;
      btn.setAttribute('aria-selected', String(active));
      btn.className = active
        ? 'guide-lang-btn px-3.5 py-1.5 text-xs font-semibold rounded-md bg-white text-slate-900 shadow-sm transition-colors whitespace-nowrap shrink-0'
        : 'guide-lang-btn px-3.5 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0';
    });
  }

  buttons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const lang = btn.getAttribute('data-guide-lang') || 'en';
      setLanguage(lang);
    });
  });

  const params = new URLSearchParams(window.location.search);
  const initialLang = params.get('lang');
  if (initialLang === 'roman' || initialLang === 'ur' || initialLang === 'en') {
    setLanguage(initialLang);
  }
})();
