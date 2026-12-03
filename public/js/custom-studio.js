(function () {
  'use strict';

  const form = document.getElementById('custom-endpoint-form');
  if (!form) return;

  const slugInput = document.getElementById('custom-slug');
  const nameInput = document.getElementById('custom-name');
  const modeSelect = document.getElementById('custom-mode');
  const methodSelect = document.getElementById('custom-method');
  const statusSelect = document.getElementById('custom-status');
  const jsonInput = document.getElementById('custom-json-input');
  const jsonStatus = document.getElementById('custom-json-status');
  const saveFeedback = document.getElementById('custom-save-feedback');
  const autoSlugBtn = document.getElementById('custom-auto-slug-btn');
  const addRowBtn = document.getElementById('custom-add-row-btn');
  const formatBtn = document.getElementById('custom-format-btn');
  const resetBtn = document.getElementById('custom-reset-btn');

  const testerBasePrefix = document.getElementById('tester-base-prefix');
  const testerSuffix = document.getElementById('tester-suffix');
  const testerRunBtn = document.getElementById('tester-run-btn');
  const testerCopyUrlBtn = document.getElementById('tester-copy-url-btn');
  const testerCopyFetchBtn = document.getElementById('tester-copy-fetch-btn');
  const testerFullPath = document.getElementById('tester-full-path');
  const testerStatus = document.getElementById('tester-status');
  const testerLatency = document.getElementById('tester-latency');
  const testerOutput = document.getElementById('tester-output');

  const savedListEl = document.getElementById('saved-endpoints-list');
  const savedCountEl = document.getElementById('saved-endpoints-count');

  const TEMPLATES = {
    students: {
      slug: 'students',
      name: 'Students Dataset',
      mode: 'collection',
      data: [
        { id: 1, name: 'Amina Qureshi', grade: 'A', department: 'Computer Science', city: 'Lahore', active: true },
        { id: 2, name: 'Bilal Siddiqui', grade: 'A-', department: 'Software Engineering', city: 'Karachi', active: true },
        { id: 3, name: 'Zara Mansoor', grade: 'B+', department: 'Data Science', city: 'Islamabad', active: false },
      ],
    },
    orders: {
      slug: 'orders',
      name: 'E-Commerce Orders',
      mode: 'collection',
      data: [
        { id: 101, customer: 'Hassan Raza', total: 149.5, currency: 'USD', status: 'delivered', itemsCount: 3 },
        { id: 102, customer: 'Sana Tariq', total: 89.0, currency: 'USD', status: 'processing', itemsCount: 2 },
        { id: 103, customer: 'Omar Farooq', total: 224.99, currency: 'USD', status: 'shipped', itemsCount: 5 },
      ],
    },
    movies: {
      slug: 'movies',
      name: 'Movies Catalog',
      mode: 'collection',
      data: [
        { id: 1, title: 'Midnight Express', genre: 'Thriller', year: 2024, rating: 8.4 },
        { id: 2, title: 'City of Lights', genre: 'Drama', year: 2025, rating: 8.1 },
        { id: 3, title: 'Orbit Zero', genre: 'Sci-Fi', year: 2026, rating: 8.7 },
      ],
    },
    profile: {
      slug: 'app-config',
      name: 'App Config Object',
      mode: 'raw',
      data: {
        appName: 'My Custom App',
        version: '1.0.0',
        maintenance: false,
        features: { darkHeader: true, customEndpoints: true },
        supportEmail: 'hello@example.com',
      },
    },
  };

  function getActiveSlug() {
    return (slugInput.value || 'students').trim().toLowerCase() || 'students';
  }

  function syncSlugMirrors() {
    const slug = getActiveSlug();
    document.querySelectorAll('.custom-slug-mirror').forEach(function (el) {
      el.textContent = slug;
    });
    if (testerBasePrefix) {
      testerBasePrefix.textContent = '/api/custom/' + slug;
    }
    if (testerFullPath) {
      const suffix = testerSuffix ? testerSuffix.value.trim() : '';
      testerFullPath.textContent = '/api/custom/' + slug + suffix;
    }
  }

  function validateJsonEditor() {
    const raw = jsonInput.value.trim();
    if (!raw) {
      jsonStatus.textContent = 'Empty JSON payload';
      jsonStatus.className = 'text-xs font-mono tabular-nums text-rose-400';
      return { valid: false, parsed: null };
    }
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        jsonStatus.textContent = 'Valid JSON · ' + parsed.length + ' items';
      } else if (typeof parsed === 'object' && parsed !== null) {
        jsonStatus.textContent = 'Valid JSON · Object (' + Object.keys(parsed).length + ' keys)';
      } else {
        jsonStatus.textContent = 'Valid JSON · Primitive';
      }
      jsonStatus.className = 'text-xs font-mono tabular-nums text-teal-400';
      return { valid: true, parsed };
    } catch (err) {
      jsonStatus.textContent = 'Invalid JSON: ' + (err instanceof Error ? err.message : 'Syntax error');
      jsonStatus.className = 'text-xs font-mono text-rose-400 truncate max-w-[260px]';
      return { valid: false, parsed: null };
    }
  }

  function showFeedback(message, isError) {
    if (!saveFeedback) return;
    saveFeedback.textContent = message;
    saveFeedback.className = isError
      ? 'text-xs font-medium text-rose-600'
      : 'text-xs font-medium text-teal-700';
    saveFeedback.classList.remove('hidden');
  }

  function copyWithButton(text, btn) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(function () {
      const orig = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(function () {
        btn.textContent = orig;
      }, 1400);
    });
  }

  async function runTesterFor(slug, suffixOverride) {
    const cleanSlug = (slug || getActiveSlug()).toLowerCase();
    const suffix = typeof suffixOverride === 'string' ? suffixOverride : (testerSuffix ? testerSuffix.value.trim() : '');
    const path = '/api/custom/' + cleanSlug + suffix;
    if (testerFullPath) testerFullPath.textContent = path;
    if (testerStatus) {
      testerStatus.textContent = 'Fetching...';
      testerStatus.className = 'text-amber-400';
    }
    const start = performance.now();
    try {
      const res = await fetch(path);
      const ms = Math.max(1, Math.round(performance.now() - start));
      const data = await res.json();
      if (testerOutput) testerOutput.textContent = JSON.stringify(data, null, 2);
      if (testerStatus) {
        testerStatus.textContent = res.status + ' ' + (res.ok ? 'OK' : 'Error');
        testerStatus.className = res.ok ? 'text-teal-400' : 'text-rose-400';
      }
      if (testerLatency) testerLatency.textContent = ms + ' ms';
    } catch (err) {
      if (testerOutput) testerOutput.textContent = JSON.stringify({ error: String(err) }, null, 2);
      if (testerStatus) {
        testerStatus.textContent = 'Error';
        testerStatus.className = 'text-rose-400';
      }
    }
  }

  function renderSavedEndpoints(endpoints) {
    if (!savedListEl) return;
    if (savedCountEl) {
      savedCountEl.textContent = endpoints.length + ' saved';
    }
    savedListEl.replaceChildren();

    if (!endpoints || endpoints.length === 0) {
      const emptyWrap = document.createElement('div');
      emptyWrap.className = 'p-6 text-center';
      const p1 = document.createElement('p');
      p1.className = 'text-sm text-slate-600';
      p1.textContent = 'No custom endpoints published yet.';
      const p2 = document.createElement('p');
      p2.className = 'mt-1 text-xs text-slate-500';
      p2.textContent = 'Save the starter "students" dataset on the left to create your first live endpoint.';
      emptyWrap.appendChild(p1);
      emptyWrap.appendChild(p2);
      savedListEl.appendChild(emptyWrap);
      return;
    }

    endpoints.forEach(function (ep) {
      const row = document.createElement('div');
      row.className = 'p-4 hover:bg-neutral-50 transition-colors';
      row.setAttribute('data-endpoint-code', ep.code);

      const outer = document.createElement('div');
      outer.className = 'flex items-start justify-between gap-3';

      const info = document.createElement('div');
      info.className = 'min-w-0';

      const title = document.createElement('p');
      title.className = 'text-sm font-semibold text-slate-900 truncate';
      title.textContent = ep.name || ep.code;

      const urlP = document.createElement('p');
      urlP.className = 'mt-0.5 text-xs font-mono text-indigo-600 truncate';
      urlP.textContent = '/api/custom/' + ep.code;

      const meta = document.createElement('p');
      meta.className = 'mt-1 text-xs text-slate-500 tabular-nums';
      const countLabel = ep.mode === 'collection' && Array.isArray(ep.payload) ? ep.payload.length + ' items' : 'Raw JSON';
      meta.textContent = ep.method + ' · ' + ep.statusCode + ' · ' + countLabel + ' · ' + (ep.hits || 0) + ' hits';

      info.appendChild(title);
      info.appendChild(urlP);
      info.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1.5 shrink-0';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'ep-load-btn px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors';
      loadBtn.setAttribute('data-load-code', ep.code);
      loadBtn.textContent = 'Load';

      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'ep-test-btn px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded transition-colors';
      testBtn.setAttribute('data-test-code', ep.code);
      testBtn.textContent = 'Test';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ep-delete-btn px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded transition-colors';
      delBtn.setAttribute('data-delete-code', ep.code);
      delBtn.textContent = 'Delete';

      actions.appendChild(loadBtn);
      actions.appendChild(testBtn);
      actions.appendChild(delBtn);

      outer.appendChild(info);
      outer.appendChild(actions);
      row.appendChild(outer);
      savedListEl.appendChild(row);
    });
  }

  async function refreshSavedEndpoints() {
    try {
      const res = await fetch('/api/custom');
      if (!res.ok) return;
      const data = await res.json();
      renderSavedEndpoints(data.endpoints || []);
    } catch {
      // ignore transient refresh failure
    }
  }

  // Event listeners
  slugInput.addEventListener('input', syncSlugMirrors);
  if (testerSuffix) {
    testerSuffix.addEventListener('input', syncSlugMirrors);
  }
  jsonInput.addEventListener('input', validateJsonEditor);

  if (autoSlugBtn) {
    autoSlugBtn.addEventListener('click', function () {
      const rand = Math.random().toString(36).slice(2, 6) + '-' + Math.floor(100 + Math.random() * 900);
      slugInput.value = 'mock-' + rand;
      syncSlugMirrors();
    });
  }

  document.querySelectorAll('.tpl-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const key = btn.getAttribute('data-template');
      const tpl = key ? TEMPLATES[key] : null;
      if (!tpl) return;
      slugInput.value = tpl.slug;
      nameInput.value = tpl.name;
      modeSelect.value = tpl.mode;
      jsonInput.value = JSON.stringify(tpl.data, null, 2);
      syncSlugMirrors();
      validateJsonEditor();
    });
  });

  if (formatBtn) {
    formatBtn.addEventListener('click', function () {
      const check = validateJsonEditor();
      if (check.valid) {
        jsonInput.value = JSON.stringify(check.parsed, null, 2);
      }
    });
  }

  if (addRowBtn) {
    addRowBtn.addEventListener('click', function () {
      const check = validateJsonEditor();
      if (!check.valid || !Array.isArray(check.parsed)) {
        showFeedback('Add Row works when your JSON payload is an array.', true);
        return;
      }
      const list = check.parsed;
      const last = list.length > 0 && typeof list[list.length - 1] === 'object' && list[list.length - 1] !== null
        ? list[list.length - 1]
        : { id: 0, title: 'New Item' };
      const clone = {};
      Object.keys(last).forEach(function (k) {
        const val = last[k];
        if (k === 'id' && typeof val === 'number') {
          clone[k] = val + 1;
        } else if (typeof val === 'string') {
          clone[k] = 'Sample ' + k;
        } else {
          clone[k] = val;
        }
      });
      if (clone.id === undefined) {
        clone.id = list.length + 1;
      }
      list.push(clone);
      jsonInput.value = JSON.stringify(list, null, 2);
      validateJsonEditor();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      const tpl = TEMPLATES.students;
      slugInput.value = tpl.slug;
      nameInput.value = tpl.name;
      modeSelect.value = tpl.mode;
      methodSelect.value = 'GET';
      statusSelect.value = '200';
      jsonInput.value = JSON.stringify(tpl.data, null, 2);
      if (saveFeedback) saveFeedback.classList.add('hidden');
      syncSlugMirrors();
      validateJsonEditor();
    });
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const check = validateJsonEditor();
    if (!check.valid) {
      showFeedback('Please fix the JSON syntax before saving.', true);
      return;
    }
    const mode = modeSelect.value;
    if (mode === 'collection' && !Array.isArray(check.parsed)) {
      showFeedback('Smart Collection mode requires a JSON array ([...]). Switch to Raw JSON for objects.', true);
      return;
    }

    const code = getActiveSlug();
    if (!/^[a-zA-Z0-9_-]{2,40}$/.test(code)) {
      showFeedback('Slug must be 2–40 chars (letters, numbers, hyphens, underscores).', true);
      return;
    }

    try {
      const res = await fetch('/api/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code,
          name: nameInput.value.trim() || code,
          mode: mode,
          method: methodSelect.value,
          statusCode: Number(statusSelect.value),
          payload: check.parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback(data.message || 'Failed to save endpoint.', true);
        return;
      }
      showFeedback('Published at /api/custom/' + data.code, false);
      syncSlugMirrors();
      await refreshSavedEndpoints();
      await runTesterFor(data.code, '');
    } catch (err) {
      showFeedback('Network error while saving endpoint.', true);
    }
  });

  if (testerRunBtn) {
    testerRunBtn.addEventListener('click', function () {
      runTesterFor(getActiveSlug());
    });
  }

  if (testerCopyUrlBtn) {
    testerCopyUrlBtn.addEventListener('click', function () {
      const suffix = testerSuffix ? testerSuffix.value.trim() : '';
      copyWithButton(window.location.origin + '/api/custom/' + getActiveSlug() + suffix, testerCopyUrlBtn);
    });
  }

  if (testerCopyFetchBtn) {
    testerCopyFetchBtn.addEventListener('click', function () {
      const suffix = testerSuffix ? testerSuffix.value.trim() : '';
      const url = window.location.origin + '/api/custom/' + getActiveSlug() + suffix;
      const snippet = "fetch('" + url + "')\n  .then(res => res.json())\n  .then(console.log);";
      copyWithButton(snippet, testerCopyFetchBtn);
    });
  }

  if (savedListEl) {
    savedListEl.addEventListener('click', async function (e) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      const loadCode = target.getAttribute('data-load-code');
      if (loadCode) {
        try {
          const res = await fetch('/api/custom/manage/' + encodeURIComponent(loadCode));
          if (!res.ok) return;
          const record = await res.json();
          slugInput.value = record.code;
          nameInput.value = record.name || record.code;
          modeSelect.value = record.mode === 'raw' ? 'raw' : 'collection';
          methodSelect.value = record.method || 'GET';
          statusSelect.value = String(record.statusCode || 200);
          jsonInput.value = JSON.stringify(record.payload, null, 2);
          syncSlugMirrors();
          validateJsonEditor();
          showFeedback('Loaded "' + record.code + '" into editor.', false);
        } catch {
          showFeedback('Failed to load endpoint.', true);
        }
        return;
      }

      const testCode = target.getAttribute('data-test-code');
      if (testCode) {
        slugInput.value = testCode;
        if (testerSuffix) testerSuffix.value = '';
        syncSlugMirrors();
        await runTesterFor(testCode, '');
        return;
      }

      const deleteCode = target.getAttribute('data-delete-code');
      if (deleteCode) {
        try {
          const res = await fetch('/api/custom/manage/' + encodeURIComponent(deleteCode), { method: 'DELETE' });
          if (res.ok) {
            showFeedback('Deleted "' + deleteCode + '".', false);
            await refreshSavedEndpoints();
          }
        } catch {
          showFeedback('Failed to delete endpoint.', true);
        }
      }
    });
  }

  syncSlugMirrors();
  validateJsonEditor();
})();
