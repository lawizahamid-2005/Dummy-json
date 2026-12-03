(function () {
  'use strict';

  // Mobile menu toggle
  const menuToggle = document.getElementById('mobile-menu-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', function () {
      const isHidden = mobileMenu.classList.toggle('hidden');
      menuToggle.setAttribute('aria-expanded', String(!isHidden));
    });
  }

  // Generic clipboard copy helper
  function copyText(text, btn) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(function () {
      const original = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(function () {
        btn.textContent = original;
      }, 1400);
    });
  }

  document.querySelectorAll('.copy-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const text = btn.getAttribute('data-copy-text') || '';
      copyText(text, btn);
    });
  });

  // Home Hero Live Endpoint Preview
  const heroOutput = document.getElementById('hero-json-output');
  const heroStatus = document.getElementById('hero-status');
  const heroRequestUrl = document.getElementById('hero-request-url');
  const heroRunBtn = document.getElementById('hero-run-btn');
  const heroCopyBtn = document.getElementById('hero-copy-btn');
  const heroTabs = document.querySelectorAll('.hero-tab');

  if (heroOutput && heroTabs.length > 0) {
    let activeEndpoint = '/api/posts/1';

    async function fetchHeroEndpoint(path) {
      activeEndpoint = path;
      if (heroRequestUrl) {
        heroRequestUrl.textContent = window.location.origin + path;
      }
      if (heroStatus) {
        heroStatus.textContent = 'Fetching...';
        heroStatus.className = 'text-xs font-mono tabular-nums text-amber-400';
      }
      const start = performance.now();
      try {
        const res = await fetch(path);
        const ms = Math.max(1, Math.round(performance.now() - start));
        const data = await res.json();
        heroOutput.textContent = JSON.stringify(data, null, 2);
        if (heroStatus) {
          heroStatus.textContent = res.status + ' OK · ' + ms + ' ms';
          heroStatus.className = res.ok
            ? 'text-xs font-mono tabular-nums text-teal-400'
            : 'text-xs font-mono tabular-nums text-rose-400';
        }
      } catch (err) {
        if (heroStatus) {
          heroStatus.textContent = 'Error';
          heroStatus.className = 'text-xs font-mono tabular-nums text-rose-400';
        }
        heroOutput.textContent = JSON.stringify({ error: String(err) }, null, 2);
      }
    }

    heroTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        heroTabs.forEach(function (t) {
          t.className =
            'hero-tab px-2.5 py-1.5 text-xs font-mono font-medium rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0';
        });
        tab.className =
          'hero-tab px-2.5 py-1.5 text-xs font-mono font-medium rounded-md bg-indigo-600 text-white transition-colors whitespace-nowrap shrink-0';
        const path = tab.getAttribute('data-hero-endpoint') || '/api/posts/1';
        fetchHeroEndpoint(path);
      });
    });

    if (heroRunBtn) {
      heroRunBtn.addEventListener('click', function () {
        fetchHeroEndpoint(activeEndpoint);
      });
    }

    if (heroCopyBtn) {
      heroCopyBtn.addEventListener('click', function () {
        copyText(heroOutput.textContent || '', heroCopyBtn);
      });
    }
  }

  // Docs Output Toggle ("Show Output" / "Hide Output")
  document.querySelectorAll('.toggle-output-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const targetId = btn.getAttribute('data-toggle-output');
      const panel = targetId ? document.getElementById(targetId) : null;
      if (!panel) return;
      const isHidden = panel.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', String(!isHidden));
      const label = btn.querySelector('.toggle-label');
      if (label) {
        label.textContent = isHidden ? 'Show Output' : 'Hide Output';
      }
    });
  });

  // Docs Live Run per endpoint
  document.querySelectorAll('.run-endpoint-btn').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      const endpoint = btn.getAttribute('data-run-endpoint');
      const targetId = btn.getAttribute('data-target-id');
      if (!endpoint || !targetId) return;

      const panel = document.getElementById(targetId);
      const pre = document.getElementById('pre-' + targetId);
      const statusEl = document.getElementById('status-' + targetId);
      const timeEl = document.getElementById('time-' + targetId);
      const toggleBtn = document.querySelector('[data-toggle-output="' + targetId + '"]');

      if (panel && panel.classList.contains('hidden')) {
        panel.classList.remove('hidden');
        if (toggleBtn) {
          toggleBtn.setAttribute('aria-expanded', 'true');
          const lbl = toggleBtn.querySelector('.toggle-label');
          if (lbl) lbl.textContent = 'Hide Output';
        }
      }

      if (timeEl) timeEl.textContent = 'Loading...';
      const start = performance.now();
      try {
        const res = await fetch(endpoint);
        const ms = Math.max(1, Math.round(performance.now() - start));
        const data = await res.json();
        if (pre) pre.textContent = JSON.stringify(data, null, 2);
        if (statusEl) {
          statusEl.textContent = res.status + ' ' + (res.ok ? 'OK' : 'Error');
          statusEl.className = res.ok ? 'text-teal-700 font-medium' : 'text-rose-600 font-medium';
        }
        if (timeEl) timeEl.textContent = 'Live · ' + ms + ' ms';
      } catch (err) {
        if (pre) pre.textContent = JSON.stringify({ error: String(err) }, null, 2);
        if (statusEl) {
          statusEl.textContent = 'Network Error';
          statusEl.className = 'text-rose-600 font-medium';
        }
        if (timeEl) timeEl.textContent = 'Failed';
      }
    });
  });

  // Docs Interactive Playground
  const pgResource = document.getElementById('pg-resource');
  const pgMode = document.getElementById('pg-mode');
  const pgLimit = document.getElementById('pg-limit');
  const pgSkip = document.getElementById('pg-skip');
  const pgId = document.getElementById('pg-id');
  const pgQuery = document.getElementById('pg-query');
  const pgSelect = document.getElementById('pg-select');
  const pgSort = document.getElementById('pg-sort');
  const pgOrder = document.getElementById('pg-order');
  const pgPreviewUrl = document.getElementById('pg-preview-url');
  const pgSendBtn = document.getElementById('pg-send-btn');
  const pgOutput = document.getElementById('pg-output');
  const pgStatus = document.getElementById('pg-status');
  const pgLatency = document.getElementById('pg-latency');

  const pgLimitWrap = document.getElementById('pg-limit-wrap');
  const pgSkipWrap = document.getElementById('pg-skip-wrap');
  const pgIdWrap = document.getElementById('pg-id-wrap');
  const pgQueryWrap = document.getElementById('pg-query-wrap');
  const pgExtraFields = document.getElementById('pg-extra-fields');

  if (pgResource && pgMode && pgSendBtn && pgOutput) {
    function buildPlaygroundPath() {
      const resource = pgResource.value;
      const mode = pgMode.value;

      if (mode === 'single') {
        const id = Math.max(1, Number.parseInt(pgId.value || '1', 10) || 1);
        return '/api/' + resource + '/' + id;
      }

      const params = new URLSearchParams();
      if (mode === 'search') {
        params.set('q', (pgQuery.value || 'a').trim());
      }
      if (pgLimit && pgLimit.value !== '') {
        params.set('limit', pgLimit.value);
      }
      if (pgSkip && pgSkip.value !== '') {
        params.set('skip', pgSkip.value);
      }
      if (pgSelect && pgSelect.value.trim()) {
        params.set('select', pgSelect.value.trim());
      }
      if (pgSort && pgSort.value.trim()) {
        params.set('sortBy', pgSort.value.trim());
        if (pgOrder) params.set('order', pgOrder.value);
      }

      const qs = params.toString();
      return '/api/' + resource + (mode === 'search' ? '/search' : '') + (qs ? '?' + qs : '');
    }

    function syncPlaygroundVisibility() {
      const mode = pgMode.value;
      if (pgLimitWrap) pgLimitWrap.classList.toggle('hidden', mode === 'single');
      if (pgSkipWrap) pgSkipWrap.classList.toggle('hidden', mode === 'single');
      if (pgExtraFields) pgExtraFields.classList.toggle('hidden', mode === 'single');
      if (pgIdWrap) pgIdWrap.classList.toggle('hidden', mode !== 'single');
      if (pgQueryWrap) pgQueryWrap.classList.toggle('hidden', mode !== 'search');

      if (pgPreviewUrl) {
        pgPreviewUrl.textContent = window.location.origin + buildPlaygroundPath();
      }
    }

    async function executePlayground() {
      const path = buildPlaygroundPath();
      if (pgPreviewUrl) {
        pgPreviewUrl.textContent = window.location.origin + path;
      }
      if (pgStatus) {
        pgStatus.textContent = 'Loading...';
        pgStatus.className = 'text-amber-400';
      }
      const start = performance.now();
      try {
        const res = await fetch(path);
        const ms = Math.max(1, Math.round(performance.now() - start));
        const data = await res.json();
        pgOutput.textContent = JSON.stringify(data, null, 2);
        if (pgStatus) {
          pgStatus.textContent = res.status + ' ' + (res.ok ? 'OK' : 'Error');
          pgStatus.className = res.ok ? 'text-teal-400' : 'text-rose-400';
        }
        if (pgLatency) {
          pgLatency.textContent = ms + ' ms';
        }
      } catch (err) {
        pgOutput.textContent = JSON.stringify({ error: String(err) }, null, 2);
        if (pgStatus) {
          pgStatus.textContent = 'Error';
          pgStatus.className = 'text-rose-400';
        }
      }
    }

    [pgResource, pgMode, pgLimit, pgSkip, pgId, pgQuery, pgSelect, pgSort, pgOrder].forEach(function (el) {
      if (el) {
        el.addEventListener('input', syncPlaygroundVisibility);
        el.addEventListener('change', syncPlaygroundVisibility);
      }
    });

    pgSendBtn.addEventListener('click', executePlayground);
    syncPlaygroundVisibility();
  }
})();
