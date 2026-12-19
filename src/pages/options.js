/* CookieBridge options controller. */
(function (global) {
  'use strict';

  const CB = global.CB;
  const ui = global.CBUI;
  const MODE_LABELS = {
    merge: '双向合并',
    upload: '仅上传',
    download: '仅下载',
    import: '导入'
  };
  const TRIGGER_LABELS = {
    manual: '手动',
    auto: '自动',
    startup: '启动',
    import: '导入'
  };
  const TAB_NAMES = ['sync', 'sites', 'history', 'settings', 'about'];

  const state = {
    settings: null,
    meta: null,
    history: [],
    overview: null,
    initialized: false,
    filling: false,
    saving: false,
    saveTimer: 0,
    saveChain: Promise.resolve(),
    clearArmed: false,
    importText: ''
  };

  const el = {};
  const switches = {};
  let tabsHandle = null;
  let saveStateTimer = 0;

  function q(id) { return document.getElementById(id); }
  function checkedRadio(name) {
    const input = document.querySelector('input[name="' + name + '"]:checked');
    return input ? input.value : '';
  }

  function syncSegmented() {
    document.querySelectorAll('.segmented label').forEach(function (label) {
      const input = label.querySelector('input');
      label.classList.toggle('is-selected', !!(input && input.checked));
    });
  }

  function cache() {
    [
      'saveState', 'headerStatus', 'headerDot', 'headerStatusText', 'headerSync', 'tabs',
      'davLanUrl', 'davUrl', 'davUser', 'davPass', 'davPassToggle', 'endpointMode',
      'filePreview', 'testStatus', 'testResults', 'testBtn',
      'connectionBadge', 'conflict', 'autoMinutes', 'encryption', 'passphraseField', 'passphrase',
      'passphraseToggle', 'encryptionNotice', 'includeSession', 'cryptoBadge', 'cryptoBadgeText',
      'statTotal', 'statDomains', 'statSecure', 'statSession', 'lastSyncText', 'lastResultText',
      'remotePath', 'syncNow', 'syncNowLabel',
      'siteRuleHint', 'filterNote', 'listTitle', 'listCount', 'addDomainForm', 'domainInput',
      'addDomainBtn', 'addCurrentBtn', 'domainList',
      'clearHistoryBtn', 'historyList',
      'theme', 'reflection', 'reduceMotion', 'deviceName', 'deviceId',
      'exportBtn', 'importBtn', 'resetSettings', 'aboutVersion',
      'fileInput', 'importDialog', 'importMeta', 'importBody', 'closeImport', 'cancelImport',
      'confirmImport', 'resetDialog', 'cancelReset', 'confirmReset'
    ].forEach(function (id) { el[id] = q(id); });
    el.panels = Array.prototype.slice.call(document.querySelectorAll('[data-panel]'));
    el.tabButtons = Array.prototype.slice.call(document.querySelectorAll('#tabs [role="tab"]'));
  }

  function collect() {
    const base = JSON.parse(JSON.stringify(state.settings || CB.defaultSettings(navigator.userAgent)));
    base.deviceName = el.deviceName.value.trim() || base.deviceName;
    base.transport.webdav.lanUrl = el.davLanUrl.value.trim();
    base.transport.webdav.url = el.davUrl.value.trim();
    base.transport.webdav.endpointMode = el.endpointMode.value;
    base.transport.webdav.username = el.davUser.value.trim();
    base.transport.webdav.password = el.davPass.value;
    base.encryption.enabled = el.encryption.checked;
    base.encryption.passphrase = el.passphrase.value;
    base.filter.mode = checkedRadio('filterMode') || base.filter.mode;
    base.sync.mode = checkedRadio('syncMode') || base.sync.mode;
    base.sync.conflict = el.conflict.value;
    base.sync.autoMinutes = Number(el.autoMinutes.value) || 0;
    base.sync.includeSession = el.includeSession.checked;
    base.ui.theme = el.theme.value;
    base.ui.reflection = el.reflection.value;
    base.ui.reduceMotion = el.reduceMotion.checked;
    return base;
  }

  function readStatus(settings) {
    const transportReady = CB.isTransportReady(settings);
    const encryptionReady = CB.isEncryptionReady(settings);
    return {
      transportReady,
      encryptionReady,
      encryptionEnabled: !!(settings.encryption && settings.encryption.enabled),
      ready: transportReady && encryptionReady
    };
  }

  function setSaveState(text, kind) {
    clearTimeout(saveStateTimer);
    const dot = el.saveState.querySelector('.dot');
    const label = el.saveState.querySelector('span:not(.dot)');
    if (dot) dot.className = 'dot' + (kind ? ' ' + kind : ' ok');
    if (label) label.textContent = text;
    if (kind !== 'err') {
      saveStateTimer = setTimeout(function () {
        if (dot) dot.className = 'dot ok';
        if (label) label.textContent = '自动保存';
      }, 2400);
    }
  }

  function updateConnectionPreview() {
    if (!state.settings) return;
    const endpoints = CB.webdavEndpoints(collect());
    el.filePreview.textContent = endpoints.length
      ? endpoints.map(function (endpoint) {
        return endpoint.label + '：' + endpoint.fileUrl;
      }).join('\n')
      : '尚未填写目录';
  }

  function updateEncryptionNotice() {
    const enabled = el.encryption.checked;
    const length = el.passphrase.value.length;
    el.passphrase.disabled = !enabled;
    el.passphraseField.classList.toggle('is-disabled', !enabled);
    el.passphraseToggle.disabled = !enabled;
    if (el.cryptoBadge) {
      const dot = el.cryptoBadge.querySelector('.dot');
      if (dot) dot.className = 'dot ' + (enabled ? 'ok' : 'warn');
      if (el.cryptoBadgeText) el.cryptoBadgeText.textContent = enabled ? 'AES-256-GCM' : '明文模式';
    }
    if (!enabled) {
      el.encryptionNotice.className = 'notice danger';
      el.encryptionNotice.textContent = '明文模式会把 Cookie 完整暴露给 WebDAV 服务商与任何拿到文件的人，仅建议在受控网络使用。';
      return;
    }
    if (length === 0) {
      el.encryptionNotice.className = 'notice warn';
      el.encryptionNotice.textContent = '还没有设置同步口令。口令至少 8 个字符，两台浏览器必须一致。';
      return;
    }
    if (length < 8) {
      el.encryptionNotice.className = 'notice warn';
      el.encryptionNotice.textContent = '口令还差 ' + (8 - length) + ' 个字符。口令是恢复同步数据的唯一方式，请妥善保管。';
      return;
    }
    el.encryptionNotice.className = 'notice ok';
    el.encryptionNotice.textContent = '已启用端到端加密。口令只保存在本机，不会写入远端文件。';
  }

  function updateStatus() {
    const draft = collect();
    const status = readStatus(draft);
    const last = state.meta && state.meta.lastResult;
    let kind = 'warn';
    let text = '未配置 WebDAV';
    if (!status.transportReady) {
      kind = 'warn';
      text = '未配置 WebDAV';
    } else if (!status.encryptionReady) {
      kind = 'warn';
      text = '缺少同步口令';
    } else if (last && last.ok === false) {
      kind = 'err';
      text = '上次同步失败';
    } else if (!status.encryptionEnabled) {
      kind = 'warn';
      text = '明文模式';
    } else {
      kind = 'ok';
      text = '已连接';
    }
    el.headerDot.className = 'dot ' + kind;
    el.headerStatusText.textContent = text;

    const badgeDot = el.connectionBadge.querySelector('.dot');
    const badgeText = el.connectionBadge.querySelector('span:not(.dot)');
    if (badgeDot) badgeDot.className = 'dot ' + kind;
    if (badgeText) {
      badgeText.textContent = !status.transportReady ? '未配置'
        : !status.encryptionReady ? '缺少口令'
          : !status.encryptionEnabled ? '明文模式'
          : '可同步';
    }

    el.lastSyncText.textContent = state.meta && state.meta.lastSyncAt
      ? '上次同步：' + CB.formatRelativeTime(state.meta.lastSyncAt)
      : '还没有同步记录';
    el.lastSyncText.title = state.meta && state.meta.lastSyncAt ? CB.formatDateTime(state.meta.lastSyncAt) : '';
    if (last) {
      el.lastResultText.textContent = (last.ok ? '上次成功：' : '上次失败：') + (last.message || '');
      el.lastResultText.style.color = last.ok ? '' : 'var(--danger)';
    } else {
      el.lastResultText.textContent = status.ready ? '准备就绪' : '完成配置后即可同步';
      el.lastResultText.style.color = '';
    }
    const endpoints = CB.webdavEndpoints(draft);
    const fileUrl = endpoints.length ? endpoints[0].fileUrl : CB.transportFileUrl(draft);
    el.remotePath.textContent = fileUrl ? fileUrl.replace(/^https?:\/\//, '') : '';
    el.syncNowLabel.textContent = '立即同步';
  }

  function renderStats() {
    const stats = (state.overview && state.overview.stats) || { total: 0, domains: 0, secure: 0, session: 0 };
    el.statTotal.textContent = String(stats.total);
    el.statDomains.textContent = String(stats.domains);
    el.statSecure.textContent = String(stats.secure);
    el.statSession.textContent = String(stats.session);
    el.aboutVersion.textContent = (state.overview && state.overview.version) || '1.0.0';
    updateStatus();
    renderHistory();
  }

  function renderSites() {
    if (!state.settings) return;
    const mode = checkedRadio('filterMode') || state.settings.filter.mode;
    const listName = mode === 'allow' ? 'allow' : 'block';
    const list = state.settings.filter[listName] || [];
    el.siteRuleHint.textContent = mode === 'all'
      ? '全部站点'
      : mode === 'allow' ? '白名单 · ' + list.length + ' 个域名' : '黑名单 · ' + list.length + ' 个域名';
    el.listTitle.textContent = mode === 'allow' ? '放行的域名' : '排除的域名';
    el.listCount.textContent = String(list.length);
    if (mode === 'allow') {
      el.filterNote.className = 'notice';
      el.filterNote.textContent = '只同步列表中的域名及其子域名。列表为空时不会同步任何 Cookie。';
    } else if (mode === 'block') {
      el.filterNote.className = 'notice';
      el.filterNote.textContent = '列表中的域名及其子域名不会被同步，其余站点正常同步。';
    } else {
      el.filterNote.className = 'notice';
      el.filterNote.textContent = '全部站点模式下，下方列表作为排除清单使用；留空即同步所有站点。';
    }
    el.domainList.textContent = '';
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'domain-empty';
      empty.textContent = mode === 'allow' ? '还没有放行任何域名。' : '还没有排除任何域名。';
      el.domainList.append(empty);
      return;
    }
    for (const domain of list) {
      const row = document.createElement('div');
      row.className = 'domain-row';
      const name = document.createElement('div');
      name.className = 'grow';
      const strong = document.createElement('span');
      strong.className = 'domain-name';
      strong.textContent = domain;
      const note = document.createElement('span');
      note.className = 'domain-note';
      note.textContent = mode === 'allow' ? '放行' : '排除';
      name.append(strong, note);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.setAttribute('aria-label', '移除 ' + domain);
      remove.title = '移除';
      remove.append(ui.iconElement('trash'));
      remove.addEventListener('click', function () { removeDomain(listName, domain); });
      row.append(name, remove);
      el.domainList.append(row);
    }
  }

  function renderHistory() {
    el.historyList.textContent = '';
    const list = state.history || [];
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      const label = document.createElement('span');
      label.textContent = '还没有同步记录';
      empty.append(ui.iconElement('clock'), label);
      el.historyList.append(empty);
      return;
    }
    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'history-row';
      const dot = document.createElement('span');
      dot.className = 'dot ' + (item.ok ? 'ok' : 'err');
      const main = document.createElement('div');
      main.className = 'history-main';
      const title = document.createElement('div');
      title.className = 'history-title';
      const mode = document.createElement('b');
      mode.textContent = MODE_LABELS[item.mode] || item.mode || '同步';
      const trigger = document.createElement('span');
      trigger.className = 'pill';
      trigger.textContent = TRIGGER_LABELS[item.trigger] || item.trigger || '手动';
      const outcome = document.createElement('span');
      outcome.className = 'pill';
      outcome.textContent = item.ok ? '成功' : (item.code || '失败');
      title.append(mode, trigger, outcome);
      if (item.endpoint) {
        const endpoint = document.createElement('span');
        endpoint.className = 'pill';
        endpoint.textContent = item.endpoint === 'lan' ? '局域网' : '公网';
        title.append(endpoint);
      }
      const message = document.createElement('p');
      message.className = 'history-message';
      message.textContent = item.message || '';
      main.append(title, message);
      const meta = document.createElement('div');
      meta.className = 'history-meta';
      meta.textContent = CB.formatDateTime(item.at) +
        (item.added || item.updated ? ' · +' + item.added + ' / ~' + item.updated : '') +
        (item.durationMs ? ' · ' + (item.durationMs / 1000).toFixed(1) + 's' : '');
      row.append(dot, main, meta);
      el.historyList.append(row);
    }
  }

  function applyToForm(settings) {
    if (!settings) return;
    state.filling = true;
    el.davLanUrl.value = settings.transport.webdav.lanUrl || '';
    el.davUrl.value = settings.transport.webdav.url;
    el.endpointMode.value = settings.transport.webdav.endpointMode || 'auto';
    el.davUser.value = settings.transport.webdav.username;
    el.davPass.value = settings.transport.webdav.password;
    el.passphrase.value = settings.encryption.passphrase;
    el.deviceName.value = settings.deviceName;
    el.deviceId.value = settings.deviceId;
    el.theme.value = settings.ui.theme;
    el.reflection.value = settings.ui.reflection;
    el.conflict.value = settings.sync.conflict;
    el.autoMinutes.value = String(settings.sync.autoMinutes);
    el.encryption.checked = settings.encryption.enabled;
    el.includeSession.checked = settings.sync.includeSession;
    el.reduceMotion.checked = settings.ui.reduceMotion;
    const syncRadio = document.querySelector('input[name="syncMode"][value="' + settings.sync.mode + '"]');
    if (syncRadio) syncRadio.checked = true;
    const filterRadio = document.querySelector('input[name="filterMode"][value="' + settings.filter.mode + '"]');
    if (filterRadio) filterRadio.checked = true;
    state.filling = false;
    syncSegmented();
    for (const key of Object.keys(switches)) {
      if (switches[key] && typeof switches[key].sync === 'function') switches[key].sync();
    }
    ui.applyTheme(settings);
    updateConnectionPreview();
    updateEncryptionNotice();
    renderSites();
    if (state.overview) renderStats();
    else updateStatus();
  }

  async function refreshAll(applyForm) {
    const tab = await ui.activeWebTab();
    const url = tab ? tab.url : '';
    const responses = await Promise.all([
      ui.send({ type: 'GET_STATE' }),
      ui.send({ type: 'GET_OVERVIEW', url })
    ]);
    state.settings = responses[0].settings;
    state.meta = responses[0].meta;
    state.history = responses[0].history || [];
    state.overview = responses[1];
    if (applyForm || !state.initialized) {
      state.initialized = true;
      applyToForm(state.settings);
    } else {
      const current = ui.settings;
      if (!current
        || current.ui.theme !== state.settings.ui.theme
        || current.ui.reflection !== state.settings.ui.reflection
        || current.ui.reduceMotion !== state.settings.ui.reduceMotion) {
        ui.applyTheme(state.settings);
      }
    }
    renderStats();
    updateStatus();
    return state;
  }

  function save() {
    if (!state.settings || state.filling) return state.saveChain;
    clearTimeout(state.saveTimer);
    const task = async function () {
      state.saving = true;
      setSaveState('保存中…', 'warn');
      try {
        const draft = collect();
        const response = await ui.send({ type: 'SAVE_SETTINGS', settings: draft });
        state.settings = response.settings;
        state.meta = response.meta;
        state.history = response.history || state.history;
        ui.applyTheme(state.settings);
        updateConnectionPreview();
        updateEncryptionNotice();
        updateStatus();
        setSaveState('已保存', 'ok');
        if (response.warnings && response.warnings.length) {
          ui.toast(response.warnings[0], 'err');
        }
        return response;
      } catch (e) {
        setSaveState('保存失败', 'err');
        ui.toastError(e);
        throw e;
      } finally {
        state.saving = false;
      }
    };
    state.saveChain = state.saveChain.then(task, task);
    return state.saveChain;
  }

  function saveSoon() {
    if (state.filling) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () { save().catch(function () {}); }, 450);
  }

  function activateTab(name, fromUser) {
    if (!TAB_NAMES.includes(name)) name = 'sync';
    for (const panel of el.panels) panel.hidden = panel.dataset.panel !== name;
    let index = 0;
    el.tabButtons.forEach(function (button, i) {
      const selected = button.dataset.tab === name;
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (selected) index = i;
    });
    if (tabsHandle && !fromUser) tabsHandle.select(index);
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* ignore */ }
    if (fromUser) {
      const behavior = (state.settings && state.settings.ui.reduceMotion) ? 'auto' : 'smooth';
      try { window.scrollTo({ top: 0, behavior }); } catch (e) { window.scrollTo(0, 0); }
    }
    if (name === 'sites') renderSites();
    if (name === 'history') renderHistory();
    setTimeout(function () { if (ui.glass) ui.glass.refresh(); }, 30);
  }

  function initialTab() {
    const name = String(global.location.hash || '').replace(/^#/, '');
    return TAB_NAMES.includes(name) ? name : 'sync';
  }

  async function addDomain(raw) {
    const domain = CB.normalizeDomain(raw);
    if (!domain) {
      ui.toast('请输入有效域名，例如 example.com', 'err');
      el.domainInput.focus();
      return;
    }
    const mode = checkedRadio('filterMode') || 'all';
    const listName = mode === 'allow' ? 'allow' : 'block';
    const list = state.settings.filter[listName];
    if (list.includes(domain)) {
      ui.toast('该域名已在列表中', 'err');
      return;
    }
    list.push(domain);
    list.sort();
    el.domainInput.value = '';
    renderSites();
    updateStatus();
    try {
      await save();
      ui.toast('已添加：' + domain, 'ok');
    } catch (e) {
      ui.toastError(e);
    }
  }

  async function removeDomain(listName, domain) {
    state.settings.filter[listName] = state.settings.filter[listName].filter(function (item) {
      return item !== domain;
    });
    renderSites();
    updateStatus();
    try {
      await save();
      ui.toast('已移除：' + domain, 'ok');
    } catch (e) {
      ui.toastError(e);
    }
  }

  async function addCurrentSite() {
    const tab = await ui.activeWebTab();
    if (!tab || !ui.safeHost(tab.url)) {
      ui.toast('没有找到可用的普通网页标签页', 'err');
      return;
    }
    await addDomain(ui.safeHost(tab.url));
  }

  async function testConnection() {
    try {
      await save();
    } catch (e) {
      return;
    }
    const draft = collect();
    if (!CB.isTransportReady(draft)) {
      activateTab('sync', true);
      el.davUrl.focus();
      ui.toast('请先填写 WebDAV 目录地址', 'err');
      return;
    }
    ui.setBusy(el.testBtn, true);
    el.testStatus.className = 'tiny muted';
    el.testStatus.textContent = '正在验证目录读写…';
    try {
      const response = await ui.send({ type: 'TEST_CONNECTION' });
      renderTestResults(response.endpoints || []);
      if (response.success) {
        el.testStatus.className = 'tiny status-ok';
        el.testStatus.textContent = response.message || '连接成功，目录可读写';
        ui.toast('WebDAV 连接成功：' + (response.message || ''), 'ok');
      } else {
        el.testStatus.className = 'tiny status-err';
        el.testStatus.textContent = '所有地址都不可用';
        ui.toast('所有 WebDAV 地址都连接失败', 'err');
      }
    } catch (e) {
      el.testStatus.className = 'tiny status-err';
      el.testStatus.textContent = CB.errorInfo(e).message;
      ui.toastError(e);
    } finally {
      ui.setBusy(el.testBtn, false);
    }
  }

  function renderTestResults(results) {
    el.testResults.textContent = '';
    if (!results.length) return;
    for (const result of results) {
      const row = document.createElement('div');
      row.className = 'test-result ' + (result.ok ? 'ok' : 'err');
      const dot = document.createElement('span');
      dot.className = 'dot ' + (result.ok ? 'ok' : 'err');
      const copy = document.createElement('div');
      copy.className = 'test-result-copy';
      const label = document.createElement('b');
      label.textContent = result.endpoint ? result.endpoint.label : 'WebDAV';
      const url = document.createElement('span');
      url.className = 'mono';
      url.textContent = result.endpoint ? result.endpoint.baseUrl : '';
      const message = document.createElement('small');
      message.textContent = result.ok ? '目录可读写' : (result.error ? result.error.message : '连接失败');
      copy.append(label, url, message);
      row.append(dot, copy);
      el.testResults.append(row);
    }
  }

  async function syncNow() {
    try {
      await save();
    } catch (e) {
      return;
    }
    const draft = collect();
    const status = readStatus(draft);
    if (!status.transportReady) {
      activateTab('sync', true);
      el.davUrl.focus();
      ui.toast('请先填写 WebDAV 目录地址', 'err');
      return;
    }
    if (!status.encryptionReady) {
      activateTab('sync', true);
      el.passphrase.focus();
      ui.toast('同步口令至少 8 个字符', 'err');
      return;
    }
    ui.setBusy(el.syncNow, true);
    ui.setBusy(el.headerSync, true);
    el.syncNowLabel.textContent = '同步中…';
    try {
      const response = await ui.send({ type: 'SYNC_NOW', trigger: 'manual' });
      const result = response.result;
      ui.toast(result.message || '同步完成', result.ok ? 'ok' : 'err');
      if (result.errors && result.errors.length) {
        setTimeout(function () { ui.toast(result.errors[0], 'err'); }, 900);
      }
      await refreshAll(false);
    } catch (e) {
      ui.toastError(e);
      await refreshAll(false);
    } finally {
      ui.setBusy(el.syncNow, false);
      ui.setBusy(el.headerSync, false);
      el.syncNowLabel.textContent = '立即同步';
    }
  }

  async function exportPayload() {
    try {
      await save();
      const response = await ui.send({ type: 'EXPORT_PAYLOAD' });
      ui.downloadText(response.filename, response.text);
      ui.toast('已导出 ' + response.count + ' 条 Cookie' + (response.encrypted ? '（已加密）' : '（明文）'), 'ok');
    } catch (e) {
      ui.toastError(e);
    }
  }

  function pickImport() {
    el.fileInput.value = '';
    el.fileInput.click();
  }

  async function onFileChosen(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      await save();
      const text = await ui.readTextFile(file);
      const preview = await ui.send({ type: 'IMPORT_PREVIEW', text });
      state.importText = text;
      renderImportPreview(preview, file.name);
      if (typeof el.importDialog.showModal === 'function') el.importDialog.showModal();
      else el.importDialog.setAttribute('open', '');
    } catch (e) {
      ui.toastError(e);
      if (e && e.code === 'passphrase_required') el.passphrase.focus();
    }
  }

  function renderImportPreview(preview, filename) {
    el.importMeta.textContent = filename + ' · ' + (preview.encrypted ? '已加密' : '明文');
    el.importBody.textContent = '';
    const grid = document.createElement('div');
    grid.className = 'import-summary';
    const cells = [
      [preview.count, '文件内 Cookie'],
      [preview.allowed, '符合站点规则'],
      [preview.summary ? preview.summary.domains : 0, '域名'],
      [preview.blocked + preview.invalid + preview.partitioned, '跳过']
    ];
    for (const pair of cells) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const b = document.createElement('b');
      b.textContent = String(pair[0]);
      const s = document.createElement('span');
      s.textContent = pair[1];
      cell.append(b, s);
      grid.append(cell);
    }
    el.importBody.append(grid);
    const note = document.createElement('div');
    note.className = 'import-note';
    const source = preview.device && preview.device.name ? preview.device.name : '未知设备';
    note.textContent = '来源：' + source + ' · ' + CB.formatDateTime(preview.capturedAt) +
      '。导入只新增或覆盖同名 Cookie，不会删除现有 Cookie。';
    el.importBody.append(note);
  }

  async function confirmImport() {
    if (!state.importText) return;
    ui.setBusy(el.confirmImport, true);
    try {
      const response = await ui.send({ type: 'IMPORT_APPLY', text: state.importText });
      el.importDialog.close();
      ui.toast(response.message || '导入完成', response.ok ? 'ok' : 'err');
      await refreshAll(false);
    } catch (e) {
      ui.toastError(e);
    } finally {
      ui.setBusy(el.confirmImport, false);
    }
  }

  function clearHistory() {
    if (!state.clearArmed) {
      state.clearArmed = true;
      el.clearHistoryBtn.textContent = '再点一次清空';
      setTimeout(function () {
        state.clearArmed = false;
        el.clearHistoryBtn.textContent = '清空记录';
      }, 3000);
      return;
    }
    state.clearArmed = false;
    el.clearHistoryBtn.textContent = '清空记录';
    ui.send({ type: 'CLEAR_HISTORY' }).then(function () {
      state.history = [];
      renderHistory();
      ui.toast('同步记录已清空', 'ok');
    }).catch(ui.toastError);
  }

  async function resetSettings() {
    try {
      const response = await ui.send({ type: 'RESET_SETTINGS' });
      state.settings = response.settings;
      state.meta = response.meta;
      state.history = response.history || [];
      applyToForm(state.settings);
      renderStats();
      el.resetDialog.close();
      ui.toast('设置已重置', 'ok');
    } catch (e) {
      ui.toastError(e);
    }
  }

  function bindReveal(button, input, noun) {
    if (!button || !input) return;
    const label = noun || '密码';
    button.replaceChildren(ui.iconElement('eye'));
    button.addEventListener('click', function () {
      const visible = input.type === 'text';
      input.type = visible ? 'password' : 'text';
      button.replaceChildren(ui.iconElement(visible ? 'eye' : 'eyeOff'));
      button.setAttribute('aria-label', (visible ? '显示' : '隐藏') + label);
      button.title = (visible ? '显示' : '隐藏') + label;
    });
    button.setAttribute('aria-label', '显示' + label);
    button.title = '显示' + label;
  }

  function bind() {
    for (const input of [el.davLanUrl, el.davUrl, el.davUser, el.davPass, el.passphrase, el.deviceName]) {
      input.addEventListener('input', saveSoon);
    }
    for (const select of [el.conflict, el.autoMinutes, el.theme, el.reflection, el.endpointMode]) {
      select.addEventListener('change', saveSoon);
    }
    el.davLanUrl.addEventListener('input', function () {
      updateConnectionPreview();
      updateStatus();
    });
    el.davUrl.addEventListener('input', function () {
      updateConnectionPreview();
      updateStatus();
    });
    el.endpointMode.addEventListener('change', function () {
      updateConnectionPreview();
      updateStatus();
    });
    el.theme.addEventListener('change', function () { ui.applyTheme(collect()); });
    el.reflection.addEventListener('change', function () { ui.applyTheme(collect()); });
    el.reduceMotion.addEventListener('change', function () {
      ui.applyTheme(collect());
      saveSoon();
    });
    el.encryption.addEventListener('change', function () {
      updateEncryptionNotice();
      updateStatus();
      saveSoon();
    });
    el.includeSession.addEventListener('change', saveSoon);
    el.passphrase.addEventListener('input', function () {
      updateEncryptionNotice();
      updateStatus();
    });
    document.querySelectorAll('input[name="syncMode"]').forEach(function (input) {
      input.addEventListener('change', function () {
        syncSegmented();
        updateStatus();
        saveSoon();
      });
    });
    document.querySelectorAll('input[name="filterMode"]').forEach(function (input) {
      input.addEventListener('change', function () {
        syncSegmented();
        renderSites();
        updateStatus();
        saveSoon();
      });
    });
    el.testBtn.addEventListener('click', testConnection);
    el.syncNow.addEventListener('click', syncNow);
    el.headerSync.addEventListener('click', syncNow);
    el.exportBtn.addEventListener('click', exportPayload);
    el.importBtn.addEventListener('click', pickImport);
    el.fileInput.addEventListener('change', onFileChosen);
    el.addDomainForm.addEventListener('submit', function (event) {
      event.preventDefault();
      addDomain(el.domainInput.value);
    });
    el.addCurrentBtn.addEventListener('click', addCurrentSite);
    el.clearHistoryBtn.addEventListener('click', clearHistory);
    el.resetSettings.addEventListener('click', function () {
      if (typeof el.resetDialog.showModal === 'function') el.resetDialog.showModal();
      else el.resetDialog.setAttribute('open', '');
    });
    el.cancelReset.addEventListener('click', function () { el.resetDialog.close(); });
    el.confirmReset.addEventListener('click', resetSettings);
    el.closeImport.addEventListener('click', function () { el.importDialog.close(); });
    el.cancelImport.addEventListener('click', function () { el.importDialog.close(); });
    el.confirmImport.addEventListener('click', confirmImport);
    el.importDialog.addEventListener('click', function (event) {
      if (event.target === el.importDialog) el.importDialog.close();
    });
    el.resetDialog.addEventListener('click', function (event) {
      if (event.target === el.resetDialog) el.resetDialog.close();
    });
    bindReveal(el.davPassToggle, el.davPass, '密码');
    bindReveal(el.passphraseToggle, el.passphrase, '口令');
    if (global.CBApi.storage.onChanged) {
      global.CBApi.storage.onChanged.addListener(ui.debounce(function () {
        refreshAll(false).catch(function () {});
      }, 400));
    }
  }

  async function boot() {
    try {
      cache();
      const initial = await ui.whenReady();
      ui.init(initial);
      ui.mountButtons();
      switches.encryption = ui.mountSwitch(el.encryption);
      switches.includeSession = ui.mountSwitch(el.includeSession);
      switches.reduceMotion = ui.mountSwitch(el.reduceMotion);
      bind();
      tabsHandle = ui.mountTabs(el.tabs, {
        onSelect: function (index, node) {
          activateTab(node.dataset.tab, true);
        }
      });
      await refreshAll(true);
      syncSegmented();
      activateTab(initialTab(), false);
      setTimeout(function () { if (ui.glass) ui.glass.refresh(); }, 120);
    } catch (e) {
      console.error('CookieBridge options failed to initialise', e && e.stack ? e.stack : e);
      ui.toastError(e);
      throw e;
    }
  }

  function start() {
    const running = boot();
    global.CBOptionsBoot = running;
    running.catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(globalThis);
