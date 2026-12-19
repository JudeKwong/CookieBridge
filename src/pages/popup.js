/* CookieBridge popup controller. */
(function (global) {
  'use strict';

  const CB = global.CB;
  const ui = global.CBUI;
  const state = {
    overview: null,
    site: null,
    switchHandle: null,
    importText: '',
    importPreview: null,
    busy: false
  };

  const el = {};

  function q(id) { return document.getElementById(id); }

  function setStatus(kind, text) {
    if (!el.statusDot) return;
    el.statusDot.className = 'dot' + (kind ? ' ' + kind : '');
    el.statusText.textContent = text;
  }

  function setTransport(ready, encryptionReady, encryptionEnabled) {
    if (!ready) {
      el.transportPill.className = 'pill';
      el.transportDot.className = 'dot warn';
      el.transportText.textContent = 'WebDAV 未配置';
      return;
    }
    el.transportPill.className = 'pill';
    if (!encryptionEnabled) {
      el.transportDot.className = 'dot warn';
      el.transportText.textContent = '明文模式';
      return;
    }
    el.transportDot.className = 'dot ' + (encryptionReady ? 'ok' : 'warn');
    el.transportText.textContent = encryptionReady ? '端到端加密' : '需要同步口令';
  }

  function endpointHint(overview) {
    const endpoints = overview.endpoints || [];
    if (endpoints.length >= 2) return '局域网优先 · 公网回退';
    if (endpoints.length === 1) return endpoints[0].label;
    return '';
  }

  function render(raw) {
    const o = raw || {};
    const settings = o.settings || CB.defaultSettings(navigator.userAgent);
    const stats = o.stats || { total: 0, domains: 0, secure: 0, session: 0 };
    const meta = o.meta || { lastSyncAt: 0, lastResult: null };
    state.overview = o;
    state.site = o.site || null;
    if (settings.ui) ui.applyTheme(settings);

    el.cookieCount.textContent = String(stats.total);
    el.domainCount.textContent = String(stats.domains);
    el.lastSync.textContent = CB.formatRelativeTime(meta.lastSyncAt);
    el.lastSync.title = meta.lastSyncAt ? CB.formatDateTime(meta.lastSyncAt) : '还没有同步记录';

    const ready = !!o.transportReady;
    const encryptionReady = !!o.encryptionReady;
    const encryptionEnabled = !!(settings.encryption && settings.encryption.enabled);
    setTransport(ready, encryptionReady, encryptionEnabled);
    el.syncBtn.disabled = state.busy;
    el.syncBtn.dataset.mode = ready ? 'sync' : 'setup';
    el.syncLabel.textContent = state.busy ? '同步中…' : (ready ? '立即同步' : '配置同步');

    if (!ready) {
      setStatus('warn', '等待配置');
      el.syncHint.textContent = '在设置中连接 WebDAV，即可跨浏览器同步';
    } else if (!encryptionReady) {
      setStatus('warn', '需要口令');
      el.syncHint.textContent = '同步口令至少 8 个字符，请先到设置中填写';
    } else if (meta.lastResult && meta.lastResult.ok === false) {
      setStatus('err', '上次同步失败');
      el.syncHint.textContent = meta.lastResult.message || '打开设置查看同步记录';
    } else if (!encryptionEnabled) {
      setStatus('warn', '明文模式');
      el.syncHint.textContent = '加密已关闭，Cookie 会以明文写入 WebDAV';
    } else if (meta.lastSyncAt) {
      setStatus('ok', '已连接');
      el.syncHint.textContent = endpointHint(o) || ('远端：' + String(o.fileUrl || '').replace(/^https?:\/\//, '').slice(0, 58));
    } else {
      setStatus('ok', '可以同步');
      el.syncHint.textContent = endpointHint(o)
        ? endpointHint(o) + ' · 首次同步会建立副本'
        : '首次同步会建立远端副本';
    }

    renderSite(o.site);
    el.version.textContent = 'v' + (o.version || '1.0.0');
  }

  function renderSite(site) {
    if (!site) {
      el.siteAvatar.textContent = '?';
      el.siteDomain.textContent = '当前标签页';
      el.siteCount.textContent = '0';
      el.siteHint.textContent = '在普通网页上查看站点同步状态';
      el.siteSwitch.disabled = true;
      el.siteSwitch.checked = false;
      if (state.switchHandle) state.switchHandle.sync();
      return;
    }
    el.siteAvatar.textContent = ui.initialOf(site.domain);
    el.siteDomain.textContent = site.domain;
    el.siteDomain.title = site.domain;
    el.siteCount.textContent = String(site.total);
    el.siteHint.textContent = site.enabled
      ? (site.total ? '本站点的 Cookie 会参与同步' : '本站点暂无 Cookie')
      : '已按站点规则排除本站点';
    el.siteSwitch.disabled = false;
    el.siteSwitch.checked = !!site.enabled;
    if (state.switchHandle) state.switchHandle.sync();
  }

  async function refresh() {
    const tab = await ui.activeTab();
    const url = tab && ui.safeHost(tab.url) ? tab.url : '';
    try {
      const response = await ui.send({ type: 'GET_OVERVIEW', url });
      render(response);
    } catch (e) {
      setStatus('err', '读取失败');
      ui.toastError(e);
    }
  }

  async function openOptions() {
    try {
      await global.CBApi.runtime.openOptionsPage();
      window.close();
    } catch (e) {
      ui.toastError(e);
    }
  }

  async function onSync() {
    if (state.busy) return;
    const ready = state.overview && state.overview.transportReady && state.overview.encryptionReady;
    if (!ready) {
      await openOptions();
      return;
    }
    state.busy = true;
    ui.setBusy(el.syncBtn, true);
    el.syncLabel.textContent = '同步中…';
    try {
      const response = await ui.send({ type: 'SYNC_NOW', trigger: 'manual' });
      const result = response.result;
      ui.toast(result.message || '同步完成', result.ok ? 'ok' : 'err');
      await refresh();
    } catch (e) {
      ui.toastError(e);
      await refresh();
    } finally {
      state.busy = false;
      ui.setBusy(el.syncBtn, false);
      if (state.overview) {
        el.syncLabel.textContent = state.overview.transportReady ? '立即同步' : '配置同步';
      }
    }
  }

  async function onExport() {
    if (state.busy) return;
    try {
      const response = await ui.send({ type: 'EXPORT_PAYLOAD' });
      ui.downloadText(response.filename, response.text);
      ui.toast('已导出 ' + response.count + ' 条 Cookie' + (response.encrypted ? '（已加密）' : '（明文）'), 'ok');
    } catch (e) {
      ui.toastError(e);
    }
  }

  function onImportPick() {
    el.fileInput.value = '';
    el.fileInput.click();
  }

  async function onFileChosen(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      const text = await ui.readTextFile(file);
      const response = await ui.send({ type: 'IMPORT_PREVIEW', text });
      state.importText = text;
      state.importPreview = response;
      renderImportPreview(response, file.name);
      if (typeof el.importDialog.showModal === 'function') el.importDialog.showModal();
      else el.importDialog.setAttribute('open', '');
    } catch (e) {
      ui.toastError(e);
    }
  }

  function renderImportPreview(preview, filename) {
    el.importMeta.textContent = filename + ' · ' + (preview.encrypted ? '已加密' : '明文');
    const domains = (preview.domains || []).slice(0, 3).map(function (d) { return d.domain; }).join('、');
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
      '。导入只新增或覆盖同名 Cookie，不会删除现有 Cookie。' +
      (domains ? ' 示例域名：' + domains + '。' : '');
    el.importBody.append(note);
  }

  async function onImportConfirm() {
    if (!state.importText) return;
    ui.setBusy(el.confirmImport, true);
    try {
      const response = await ui.send({ type: 'IMPORT_APPLY', text: state.importText });
      el.importDialog.close();
      ui.toast(response.message || '导入完成', response.ok ? 'ok' : 'err');
      await refresh();
    } catch (e) {
      ui.toastError(e);
    } finally {
      ui.setBusy(el.confirmImport, false);
    }
  }

  async function onSiteToggle() {
    if (!state.site) return;
    el.siteSwitch.disabled = true;
    try {
      const response = await ui.send({ type: 'TOGGLE_SITE', domain: state.site.domain });
      ui.toast(response.enabled ? '已加入同步：' + response.domain : '已排除：' + response.domain, 'ok');
      await refresh();
    } catch (e) {
      el.siteSwitch.checked = !!state.site.enabled;
      if (state.switchHandle) state.switchHandle.sync();
      ui.toastError(e);
    } finally {
      el.siteSwitch.disabled = !state.site;
    }
  }

  function bind() {
    el.syncBtn.addEventListener('click', onSync);
    el.settingsBtn.addEventListener('click', openOptions);
    el.optionsLink.addEventListener('click', openOptions);
    el.exportBtn.addEventListener('click', onExport);
    el.importBtn.addEventListener('click', onImportPick);
    el.fileInput.addEventListener('change', onFileChosen);
    el.siteSwitch.addEventListener('change', onSiteToggle);
    el.closeImport.addEventListener('click', function () { el.importDialog.close(); });
    el.cancelImport.addEventListener('click', function () { el.importDialog.close(); });
    el.confirmImport.addEventListener('click', onImportConfirm);
    el.importDialog.addEventListener('click', function (event) {
      if (event.target === el.importDialog) el.importDialog.close();
    });
    global.CBApi.storage.onChanged.addListener(function () {
      refresh();
    });
  }

  async function boot() {
    try {
      for (const id of [
        'statusPill', 'statusDot', 'statusText', 'transportPill', 'transportText', 'cookieCount',
        'settingsBtn',
        'domainCount', 'lastSync', 'syncBtn', 'syncLabel', 'syncHint', 'siteAvatar', 'siteDomain',
        'siteCount', 'siteHint', 'siteSwitch', 'exportBtn', 'importBtn', 'optionsLink', 'version',
        'fileInput', 'importDialog', 'importMeta', 'importBody', 'closeImport', 'cancelImport',
        'confirmImport'
      ]) {
        el[id] = q(id);
      }
      el.transportDot = el.transportPill.querySelector('.dot');
      const settings = await ui.whenReady();
      ui.init(settings);
      ui.mountButtons();
      const switchHandle = ui.mountSwitch(el.siteSwitch);
      state.switchHandle = switchHandle;
      if (switchHandle) switchHandle.sync();
      bind();
      await refresh();
    } catch (e) {
      console.error('CookieBridge popup failed to initialise', e && e.stack ? e.stack : e);
      ui.toastError(e);
      throw e;
    }
  }

  function start() {
    const running = boot();
    global.CBPopupBoot = running;
    running.catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(globalThis);
