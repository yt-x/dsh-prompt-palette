/**
 * Prompt Palette — Client 半区。
 *
 * 三块界面：
 * 1. conversation.input.overlay 上的 Tab 面板：空草稿按 Tab 打开，输入即搜索；
 * 2. conversation.input.left 上的回退按钮：Tab 被宿主占用时的等价入口；
 * 3. 右栏管理页：新建、编辑、变体、版本、有效性标记、归档与导入导出。
 *
 * 键盘接管只走宿主 shortcuts.observeFixedInput，不监听 window keydown，也不猜 DOM 结构：
 * 面板要用到的 sessionId 从官方的 [data-conversation-session] 标记读取。
 */
window.__ModuleLoader__.load({
  id: 'dsh-prompt-palette',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useRef, useCallback, useSyncExternalStore } = React;
    let createPortal = null;
    try {
      const reactDom = require('react-dom');
      if (reactDom && typeof reactDom.createPortal === 'function') createPortal = reactDom.createPortal;
    } catch {
      createPortal = null;
    }

    const NS = 'prompt-palette';
    const TAB_ID = 'dsh-prompt-palette';
    const TAB_KIND = 'prompt-palette';
    const API_BASE = '/__prompt-palette/api';
    const runtime = { t: (key) => key, ctx: undefined };

    /* ------------------------------------------------------------------ */
    /* 词典                                                                */
    /* ------------------------------------------------------------------ */

    const zh = {
      'palette.title': 'Prompt 面板',
      'palette.search': '搜索标题、正文、场景、变体名',
      'palette.empty': '还没有 Prompt。到右侧 Prompt 管理页新建一条。',
      'palette.noResult': '没有匹配的 Prompt',
      'palette.hint': '↑↓ 选择 · 右键或 → 展开变体 · Enter 插入 · Esc 关闭',
      'palette.effective': '对我有效',
      'palette.formerEffective': '修改前曾有效',
      'palette.author': '作者精选',
      'palette.used': '用过 {n} 次',
      'palette.default': '默认',
      'palette.readonly': '只读：{reason}',
      'palette.insertFailed': '草稿在打开面板后已变化，未插入任何内容，请重试。',
      'palette.noShell': '找不到当前会话的输入框，无法插入。',
      'button.tooltip': '打开 Prompt 面板（Tab）',
      'button.label': 'Prompt',
      'manager.tab': 'Prompt 管理',
      'manager.guide.title': '维护 Prompt 库',
      'manager.guide.description': '把常用 Prompt 沉淀成条目，按变体和版本维护。',
      'manager.new': '新建 Prompt',
      'manager.import': '导入',
      'manager.export': '导出',
      'manager.title': '标题',
      'manager.scene': '适用场景（可选）',
      'manager.body': 'Prompt 正文',
      'manager.variant': '变体',
      'manager.newVariant': '新建变体',
      'manager.save': '保存为新版本',
      'manager.saveMeta': '保存标题与场景',
      'manager.setDefault': '设为默认',
      'manager.effective': '对我来说有效',
      'manager.archive': '归档',
      'manager.restore': '恢复',
      'manager.delete': '删除',
      'manager.versions': '历史版本',
      'manager.restoreVersion': '恢复此版本',
      'manager.archived': '已归档',
      'manager.empty': '还没有条目。点“新建 Prompt”开始。',
      'manager.selectHint': '从左侧选择一条 Prompt 进行编辑。',
      'manager.conflict': '发现同 ID 或同名条目',
      'manager.skip': '跳过冲突',
      'manager.copy': '另存为副本',
      'manager.saved': '已保存',
      'manager.close': '关闭',
      'manager.template': '下载导入模板',
      'manager.conflictMode': '导入冲突时',
      'manager.importHint': '选一个导出文件导入；同名或同 ID 时按右侧策略处理。',
      'manager.imported': '导入完成：新增 {added}，跳过 {skipped}，副本 {renamed}',
      'manager.exported': '已导出 {n} 条到下载目录',
      'manager.exportFailed': '导出失败：{message}',
      'manager.noEntries': '还没有条目：点“新建 Prompt”，或先下载导入模板再导入。',
      'manager.dirtyVariant': '当前正文有未保存修改，先保存为新版本或恢复，再切换变体。',
      'manager.savedTo': '已保存到变体：{name}',
      'manager.switched': '当前编辑的是变体：{name}',
      'sync.title': '云端同步',
      'sync.backend': '同步方式',
      'sync.backendWebdav': 'WebDAV（坚果云等）',
      'sync.backendGist': 'GitHub Gist',
      'sync.token': 'GitHub Token',
      'sync.tokenKeep': '留空则沿用已保存的 Token',
      'sync.gistId': 'Gist ID（可留空）',
      'sync.gistIdHint': '留空则首次同步时自动新建私有 Gist',
      'sync.url': '服务器地址',
      'sync.user': '用户名',
      'sync.password': '应用密码',
      'sync.passwordKeep': '留空则沿用已保存的密码',
      'sync.dir': '远端目录',
      'sync.save': '保存配置',
      'sync.run': '立即同步',
      'sync.saved': '同步配置已保存',
      'sync.notConfigured': '尚未配置同步',
      'sync.localRev': '本地 rev',
      'sync.baseRev': '上次同步 rev',
      'sync.never': '尚未同步过',
      'sync.setup': '配置',
      'sync.collapse': '收起',
      'sync.conflictHint': '两侧都有改动时会停下来，只备份不覆盖，由你决定保留哪一份。',
      'sync.resolveHint': '两侧都有改动，选一个保留哪份。',
      'sync.keepLocal': '保留本地',
      'sync.keepRemote': '保留远端',
      'sync.guideShow': '怎么获取？',
      'sync.guideHide': '收起指引',
      'sync.guideGist1': '打开 GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)。',
      'sync.guideGist2': 'Generate new token (classic)，勾选 gist 权限后生成。',
      'sync.guideGist3': '复制生成的 ghp_… 填到上方 Token；Gist ID 留空即可。',
      'sync.guideGist4': '保存配置后点“立即同步”，会自动创建私有 Gist 并回写 ID。',
      'sync.guideDav1': '坚果云 → 账户信息 → 安全选项 → 添加应用密码。',
      'sync.guideDav2': '地址填 https://dav.jianguoyun.com/dav，用户名填坚果云账号。',
      'sync.guideDav3': '应用密码填上一步生成的那串（不是登录密码）；远端目录可留默认。',
    };
    const en = Object.fromEntries(Object.keys(zh).map((key) => [key, key]));

    /* ------------------------------------------------------------------ */
    /* 小型状态容器                                                        */
    /* ------------------------------------------------------------------ */

    function createStore(initial) {
      let state = initial;
      const subs = new Set();
      return {
        subscribe: (fn) => {
          subs.add(fn);
          return () => subs.delete(fn);
        },
        get: () => state,
        set: (patch) => {
          state = { ...state, ...patch };
          subs.forEach((fn) => fn());
        },
      };
    }

    const libraryStore = createStore({
      loading: true,
      error: null,
      readonly: false,
      reason: null,
      rev: 0,
      entries: [],
    });

    const paletteStore = createStore({
      open: false,
      sessionId: null,
      query: '',
      index: 0,
      openEntryId: null,
      message: null,
    });

    function useStore(st) {
      return useSyncExternalStore(st.subscribe, st.get, st.get);
    }

    /* ------------------------------------------------------------------ */
    /* 接口访问                                                            */
    /* ------------------------------------------------------------------ */

    async function api(path, init) {
      const response = await fetch(`${API_BASE}${path}`, init);
      const json = await response.json().catch(() => ({ ok: false, code: 'bad-json', message: '响应不是合法 JSON' }));
      return { status: response.status, json };
    }

    async function loadState() {
      const { json } = await api('/state');
      if (!json.ok) {
        libraryStore.set({ loading: false, error: json.message || '读取失败' });
        return;
      }
      libraryStore.set({
        loading: false,
        error: null,
        readonly: json.readonly === true,
        reason: json.reason ?? null,
        rev: json.rev ?? 0,
        entries: Array.isArray(json.entries) ? json.entries : [],
      });
    }

    async function runCommand(command) {
      const { json } = await api('/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ command }),
      });
      if (!json.ok) {
        if (json.code === 'readonly') libraryStore.set({ readonly: true, reason: json.message });
        throw Object.assign(new Error(json.message || '操作失败'), { code: json.code });
      }
      await loadState();
      return json;
    }

    /* ------------------------------------------------------------------ */
    /* 会话与草稿                                                          */
    /* ------------------------------------------------------------------ */

    function shellFor(sessionId) {
      try {
        const conversation = runtime.ctx?.sessions?.scope(sessionId).get('conversation');
        return conversation?.input?.shell?.(sessionId) ?? null;
      } catch {
        return null;
      }
    }

    function currentTextOf(variant) {
      if (!variant?.versions?.length) return '';
      const version = variant.versions.find((item) => item.id === variant.currentVersionId) ?? variant.versions[variant.versions.length - 1];
      return version?.text ?? '';
    }

    function defaultVariantOf(entry) {
      return entry.variants?.find((item) => item.id === entry.defaultVariantId) ?? entry.variants?.[0] ?? null;
    }

    /**
     * 管理页切换变体的判定。
     * 'keep'   点击当前已选变体：保留草稿，不用库内正文覆盖未保存修改。
     * 'block'  正文已被改过又要切到别的变体：拒绝切换，避免静默丢编辑。
     * 'select' 两个变体正文相同：仍要真正切过去，让选中标记与后续保存指向目标变体。
     * 'reload' 草稿与库内一致且正文不同：切过去并载入该变体当前版本正文。
     */
    function decideVariantSwitch({ draftVariantId, draftBody, variantId, storedBody, targetBody }) {
      if (variantId === draftVariantId) return 'keep';
      if (String(draftBody ?? '') !== String(storedBody ?? '')) return 'block';
      const target = targetBody === undefined ? storedBody : targetBody;
      return String(target ?? '') === String(draftBody ?? '') ? 'select' : 'reload';
    }

    /**
     * 管理页草稿与库内数据的同步判定。
     * 返回 { draft, stored }：draft 为应显示的草稿，stored 为下一次比较用的库内快照。
     * 关键：已选变体不会因为 data.rev 变化被拨回默认变体。
     */
    function decideDraftSync({ prev, draft, entry }) {
      if (!entry) return { draft, stored: { entryId: null, variantId: null, body: null } };
      const variants = entry.variants ?? [];
      const sameEntry = prev?.entryId === entry.id;
      const keepVariant = sameEntry && draft?.variantId && variants.some((item) => item.id === draft.variantId);
      const variant = keepVariant
        ? variants.find((item) => item.id === draft.variantId)
        : defaultVariantOf(entry);
      const body = currentTextOf(variant);
      const stored = { entryId: entry.id, variantId: variant?.id ?? null, body };
      if (!sameEntry) {
        return { draft: { title: entry.title, scene: entry.scene ?? '', body, variantId: variant?.id ?? null }, stored };
      }
      const dirty = String(draft?.body ?? '') !== String(prev?.body ?? '');
      if (dirty) {
        // 用户正在编辑：保留正文与所选变体，只补标题场景。
        return { draft: { ...draft, title: entry.title, scene: entry.scene ?? '', variantId: variant?.id ?? null }, stored };
      }
      return { draft: { title: entry.title, scene: entry.scene ?? '', body, variantId: variant?.id ?? null }, stored };
    }

    function closePalette() {
      paletteStore.set({ open: false, sessionId: null, query: '', index: 0, openEntryId: null, message: null });
    }

    function openPalette(sessionId) {
      paletteStore.set({ open: true, sessionId, query: '', index: 0, openEntryId: null, message: null });
      loadState().catch(() => {});
    }

    /**
     * 插入正文到当前草稿。
     * 优先走宿主的原子插入（captureInsertion + insertText）：draftRev 不一致时
     * insertText 返回 false，此时明确失败，绝不静默追加或覆盖。
     */
    function insertIntoDraft(sessionId, text, inputActions, entryId, variantId) {
      let inserted = false;
      const atomic = typeof inputActions?.captureInsertion === 'function' && typeof inputActions?.insertText === 'function';
      if (atomic) {
        try {
          const span = inputActions.captureInsertion();
          inserted = inputActions.insertText(text, span) === true;
        } catch {
          inserted = false;
        }
        if (!inserted) {
          paletteStore.set({ message: runtime.t('palette.insertFailed') });
          return false;
        }
      } else {
        const shell = shellFor(sessionId);
        const snapshot = shell?.draftSnapshot;
        if (!shell || !snapshot) {
          paletteStore.set({ message: runtime.t('palette.noShell') });
          return false;
        }
        try {
          shell.actions.setDraft({
            text: `${snapshot.text}${text}`,
            references: snapshot.references,
            ...(snapshot.command ? { command: snapshot.command } : {}),
          });
          shell.actions.persistDraft?.();
          inserted = true;
        } catch (error) {
          paletteStore.set({ message: `${runtime.t('palette.insertFailed')} ${error.message ?? ''}`.trim() });
          return false;
        }
      }
      if (entryId) runCommand({ type: 'recordUsage', entryId, ...(variantId ? { variantId } : {}) }).catch(() => {});
      closePalette();
      requestAnimationFrame(() => {
        shellFor(sessionId)?.focus?.();
      });
      return true;
    }

    /* ------------------------------------------------------------------ */
    /* 本地模糊搜索（与 host 侧 lib/search.js 同一套权重）                 */
    /* ------------------------------------------------------------------ */

    const WEIGHT = { title: 10, scene: 4, body: 1 };

    function lower(value) {
      return String(value ?? '').toLowerCase();
    }

    function isSubsequence(needle, haystack) {
      if (needle === '') return true;
      let i = 0;
      for (let j = 0; j < haystack.length && i < needle.length; j += 1) if (haystack[j] === needle[i]) i += 1;
      return i === needle.length;
    }

    function strength(token, value) {
      const hay = lower(value);
      if (hay === '') return 0;
      const index = hay.indexOf(token);
      if (index === 0) return 2;
      if (index > 0) return 1.5;
      return isSubsequence(token, hay) ? 1 : 0;
    }

    function searchLocal(entries, query) {
      const text = lower(query).trim();
      const tokens = text === '' ? [] : text.split(/\s+/).filter(Boolean);
      const rows = [];
      for (const entry of entries) {
        if (entry.archivedAt) continue;
        if (tokens.length === 0) {
          rows.push({ entry, score: entry.favorite ? 1 : 0 });
          continue;
        }
        const names = [entry.title, ...(entry.variants ?? []).map((variant) => variant.name)];
        const bodies = (entry.variants ?? []).map(currentTextOf);
        let total = 0;
        let hit = true;
        for (const token of tokens) {
          const nameHit = Math.max(0, ...names.map((value) => strength(token, value)));
          const sceneHit = strength(token, entry.scene);
          const bodyHit = Math.max(0, ...bodies.map((value) => strength(token, value)));
          if (nameHit === 0 && sceneHit === 0 && bodyHit === 0) {
            hit = false;
            break;
          }
          total += WEIGHT.title * nameHit + WEIGHT.scene * sceneHit + WEIGHT.body * bodyHit;
        }
        if (hit) rows.push({ entry, score: total + (entry.favorite ? 3 : 0) });
      }
      rows.sort((left, right) => {
        if (right.score !== left.score) return right.score - left.score;
        const lt = Date.parse(left.entry.usage?.lastUsedAt ?? 0) || 0;
        const rt = Date.parse(right.entry.usage?.lastUsedAt ?? 0) || 0;
        if (rt !== lt) return rt - lt;
        return String(left.entry.title).localeCompare(String(right.entry.title), 'zh-Hans-CN');
      });
      return rows.map((row) => row.entry);
    }

    /* ------------------------------------------------------------------ */
    /* Tab 面板                                                            */
    /* ------------------------------------------------------------------ */

    function PaletteOverlay(props) {
      const sessionId = props?.sessionId;
      const inputActions = props?.inputActions;
      const state = useStore(paletteStore);
      const data = useStore(libraryStore);
      const inputRef = useRef(null);
      const listRef = useRef(null);
      const [anchor, setAnchor] = useState(null);

      const visible = state.open && state.sessionId === sessionId;

      const anchorRef = useRef(null);
      useEffect(() => {
        if (!visible) {
          anchorRef.current = null;
          setAnchor(null);
          return undefined;
        }
        const COM = '[data-conversation-region="composer"]';
        let frame = 0;
        const measure = () => {
          frame = 0;
          const seat = document.querySelector('[data-composer-seat]') ?? document.querySelector(COM);
          const field = document.querySelector(`${COM} [contenteditable="true"]`)
            ?? document.querySelector(`${COM} textarea`);
          const box = field ?? seat;
          if (!box) {
            if (anchorRef.current !== null) {
              anchorRef.current = null;
              setAnchor(null);
            }
            return;
          }
          const rect = box.getBoundingClientRect();
          const seatRect = (seat ?? box).getBoundingClientRect();
          if (rect.width < 40) return;
          const next = {
            left: Math.round(Math.max(8, rect.left)),
            width: Math.round(Math.max(260, Math.min(rect.width, window.innerWidth - 16))),
            bottom: Math.round(Math.max(8, window.innerHeight - seatRect.top + 8)),
            maxHeight: Math.round(Math.max(200, seatRect.top - 24)),
          };
          const prev = anchorRef.current;
          // 只在实测值真的变化时才 setState，避免每次轮询都重渲染整块面板造成卡顿。
          if (prev && prev.left === next.left && prev.width === next.width && prev.bottom === next.bottom && prev.maxHeight === next.maxHeight) return;
          anchorRef.current = next;
          setAnchor(next);
        };
        const schedule = () => {
          if (frame) return;
          frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : (setTimeout(measure, 16), 1);
        };
        measure();
        window.addEventListener?.('resize', schedule);
        let observer = null;
        try {
          if (typeof ResizeObserver !== 'undefined') {
            observer = new ResizeObserver(schedule);
            // 侧栏开合改变的是内容容器宽度，不是 body 尺寸，因此观察这几层。
            for (const node of [document.querySelector('[data-composer-seat]'), document.querySelector('[data-conversation-content]'), document.querySelector(COM)]) {
              if (node) observer.observe(node);
            }
          }
        } catch {
          observer = null;
        }
        const settle = [80, 240].map((delay) => setTimeout(schedule, delay));
        return () => {
          if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
          window.removeEventListener?.('resize', schedule);
          if (observer) observer.disconnect();
          settle.forEach((id) => clearTimeout(id));
        };
      }, [visible]);
      useEffect(() => {
        if (visible) {
          loadState().catch(() => {});
          inputRef.current?.focus();
        }
      }, [visible]);

      useEffect(() => {
        if (!visible) return undefined;
        const onDown = (event) => {
          const root = listRef.current?.parentElement;
          if (root && !root.contains(event.target)) closePalette();
        };
        document.addEventListener('mousedown', onDown, true);
        return () => document.removeEventListener('mousedown', onDown, true);
      }, [visible]);

      const entries = data.entries;
      const hits = useMemo(() => searchLocal(entries, state.query).slice(0, 60), [entries, state.query]);
      const byId = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);

      const rows = [];
      for (const entry of hits) {
        rows.push({ kind: 'entry', entryId: entry.id });
        if (state.openEntryId === entry.id) {
          for (const variant of entry.variants ?? []) {
            rows.push({ kind: 'variant', entryId: entry.id, variantId: variant.id });
          }
        }
      }

      const active = rows.length === 0 ? -1 : Math.min(state.index, rows.length - 1);

      function pick(row) {
        const entry = byId.get(row.entryId);
        if (!entry) return;
        const variant = row.kind === 'variant'
          ? entry.variants.find((item) => item.id === row.variantId)
          : defaultVariantOf(entry);
        const text = currentTextOf(variant);
        if (text.trim() === '') return;
        insertIntoDraft(sessionId, text, inputActions, entry.id, variant?.id);
      }

      function onKeyDown(event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closePalette();
          return;
        }
        if (event.key === 'Tab') {
          event.preventDefault();
          return;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (rows.length) paletteStore.set({ index: (active + 1) % rows.length, message: null });
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          if (rows.length) paletteStore.set({ index: (active - 1 + rows.length) % rows.length, message: null });
          return;
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          const row = rows[active];
          if (row) paletteStore.set({ openEntryId: row.entryId, index: active });
          return;
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          if (state.openEntryId) paletteStore.set({ openEntryId: null });
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const row = rows[active];
          if (row) pick(row);
        }
      }

      if (!visible) return null;

      const panel = h('div', {
        className: 'pp-panel',
        ref: listRef,
        onKeyDown,
        style: anchor
          ? { position: 'fixed', left: anchor.left + 'px', width: anchor.width + 'px', bottom: anchor.bottom + 'px', maxHeight: anchor.maxHeight + 'px', zIndex: 2147483000 }
          : { position: 'absolute', left: '0px', right: '0px', bottom: 'calc(100% + 8px)' },
      },
        h('div', { className: 'pp-panel__head' },
          h('input', {
            ref: inputRef,
            className: 'pp-input pp-input--search',
            placeholder: runtime.t('palette.search'),
            value: state.query,
            onChange: (event) => paletteStore.set({ query: event.target.value, index: 0, openEntryId: null, message: null }),
          }),
          state.readonly ? h('span', { className: 'pp-badge pp-badge--warn' }, runtime.t('palette.readonly').replace('{reason}', state.reason ?? '')) : null,
        ),
        state.message ? h('div', { className: 'pp-message' }, state.message) : null,
        h('div', { className: 'pp-list', role: 'listbox' },
          data.loading ? h('div', { className: 'pp-hint' }, '…') : null,
          !data.loading && entries.length === 0 ? h('div', { className: 'pp-hint' }, runtime.t('palette.empty')) : null,
          !data.loading && entries.length > 0 && rows.length === 0 ? h('div', { className: 'pp-hint' }, runtime.t('palette.noResult')) : null,
          rows.map((row, index) => {
            const entry = byId.get(row.entryId);
            if (!entry) return null;
            const selected = index === active;
            if (row.kind === 'entry') {
              const variant = defaultVariantOf(entry);
              const version = variant?.versions?.find((item) => item.id === variant.currentVersionId);
              return h('div', {
                key: `e:${entry.id}`,
                role: 'option',
                className: `pp-row${selected ? ' pp-row--active' : ''}`,
                onMouseDown: (event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  paletteStore.set({ index });
                  pick(row);
                },
                onMouseEnter: () => paletteStore.set({ index }),
                onContextMenu: (event) => {
                  event.preventDefault();
                  event.stopPropagation?.();
                  paletteStore.set({ openEntryId: state.openEntryId === entry.id ? null : entry.id, message: null });
                },
              },
                h('div', { className: 'pp-row__main' },
                  h('div', { className: 'pp-row__title' }, entry.title),
                  h('div', { className: 'pp-row__sub' },
                    entry.scene ? h('span', { className: 'pp-scene' }, entry.scene) : null,
                    entry.source === 'author' ? h('span', { className: 'pp-badge' }, runtime.t('palette.author')) : null,
                    version?.effective ? h('span', { className: 'pp-badge pp-badge--ok' }, runtime.t('palette.effective')) : null,
                    version && !version.effective && version.prevEffective ? h('span', { className: 'pp-badge' }, runtime.t('palette.formerEffective')) : null,
                    entry.usage?.count ? h('span', { className: 'pp-usage' }, runtime.t('palette.used').replace('{n}', String(entry.usage.count))) : null,
                  ),
                ),
                (entry.variants?.length ?? 0) > 1 ? h('span', { className: 'pp-count' }, `${entry.variants.length}`) : null,
              );
            }
            const variant = entry.variants.find((item) => item.id === row.variantId);
            const version = variant?.versions?.find((item) => item.id === variant.currentVersionId);
            return h('div', {
              key: `v:${row.variantId}`,
              role: 'option',
              className: `pp-row pp-row--variant${selected ? ' pp-row--active' : ''}`,
              onMouseDown: (event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                paletteStore.set({ index });
                pick(row);
              },
              onMouseEnter: () => paletteStore.set({ index }),
            },
              h('span', { className: 'pp-row__title' }, variant?.name || runtime.t('palette.default')),
              variant?.id === entry.defaultVariantId ? h('span', { className: 'pp-badge' }, runtime.t('palette.default')) : null,
              version?.effective ? h('span', { className: 'pp-badge pp-badge--ok' }, runtime.t('palette.effective')) : null,
            );
          }),
        ),
        h('div', { className: 'pp-panel__foot' }, runtime.t('palette.hint')),
      );
      return createPortal ? createPortal(panel, document.body) : panel;
    }

    function PromptButton(props) {
      const sessionId = props?.sessionId;
      return h('button', {
        type: 'button',
        className: 'pp-toolbar-button',
        title: runtime.t('button.tooltip'),
        onMouseDown: (event) => event.preventDefault(),
        onClick: () => {
          const current = paletteStore.get();
          if (current.open && current.sessionId === sessionId) closePalette();
          else openPalette(sessionId);
        },
      }, runtime.t('button.label'));
    }

    /* ------------------------------------------------------------------ */
    /* 管理页                                                              */
    /* ------------------------------------------------------------------ */

    function Badge(props) {
      return h('span', { className: `pp-badge${props.ok ? ' pp-badge--ok' : ''}` }, props.children);
    }

    function Manager() {
      const data = useStore(libraryStore);
      const [selectedId, setSelectedId] = useState(null);
      const [draft, setDraft] = useState({ title: '', scene: '', body: '', variantId: null });
      const [newEntry, setNewEntry] = useState({ title: '', scene: '', body: '' });
      const [creating, setCreating] = useState(false);
      const [variantName, setVariantName] = useState('');
      const [notice, setNoticeState] = useState(null);
      const [conflictMode, setConflictMode] = useState('skip');
      const [sync, setSync] = useState({ configured: false, loading: true });
      const [syncForm, setSyncForm] = useState({ backend: 'webdav', baseUrl: '', username: '', password: '', remoteDir: '', token: '', gistId: '' });
      const [syncBusy, setSyncBusy] = useState(false);
      const [syncMessage, setSyncMessage] = useState(null);
      const [syncOpen, setSyncOpen] = useState(false);
      const [guideOpen, setGuideOpen] = useState(false);
      const fileRef = useRef(null);
      const noticeRef = useRef(false);
      const setNotice = (value) => {
        noticeRef.current = value !== null && value !== undefined;
        setNoticeState(value);
      };

      useEffect(() => { loadState().catch(() => {}); }, []);

      const loadSync = async () => {
        const { json } = await api('/sync');
        if (!json.ok) return;
        setSync(json);
        // 首次使用自动展开配置；已配置则保持收起，侧边栏只留一行状态。
        if (json.configured !== true) setSyncOpen(true);
        setSyncForm((prev) => ({
          backend: prev.backend === 'gist' || json.backend === 'gist' ? 'gist' : 'webdav',
          baseUrl: prev.baseUrl || json.baseUrl || 'https://dav.jianguoyun.com/dav',
          username: prev.username || json.username || '',
          password: prev.password,
          remoteDir: prev.remoteDir || json.remoteDir || '/dsh-prompt-palette',
          token: prev.token,
          gistId: prev.gistId || json.gistId || '',
        }));
      };
      useEffect(() => { loadSync().catch(() => {}); }, []);

      const saveSyncConfig = async () => {
        setSyncBusy(true);
        setSyncMessage(null);
        try {
          const { json } = await api('/sync/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(syncForm),
          });
          if (!json.ok) {
            setSyncMessage(json.message || '保存失败');
            return;
          }
          setSync(json);
          setSyncForm((prev) => ({ ...prev, password: '', token: '' }));
          setSyncMessage(runtime.t('sync.saved'));
        } catch (error) {
          setSyncMessage(error.message || String(error));
        } finally {
          setSyncBusy(false);
        }
      };

      const resolveConflict = async (choice) => {
        setSyncBusy(true);
        setSyncMessage(null);
        try {
          const { json } = await api('/sync/resolve', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ choice }),
          });
          setSyncMessage(json.message || json.code || '已处理');
          if (json.action === 'pull') await loadState();
          await loadSync();
        } catch (error) {
          setSyncMessage(error.message || String(error));
        } finally {
          setSyncBusy(false);
        }
      };

      const runSync = async () => {
        setSyncBusy(true);
        setSyncMessage(null);
        try {
          const { json } = await api('/sync/run', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          });
          setSyncMessage(json.message || json.code || '同步结束');
          if (json.action === 'pull' || json.action === 'in-sync') await loadState();
          await loadSync();
        } catch (error) {
          setSyncMessage(error.message || String(error));
        } finally {
          setSyncBusy(false);
        }
      };

      /* 提示是一次性反馈：用户一旦继续编辑就清掉，避免旧提示长期驻留。 */
      const clearNotice = () => {
        if (noticeRef.current) setNotice(null);
      };
      const editDraft = (patch) => {
        clearNotice();
        setDraft({ ...draft, ...patch });
      };

      const entries = data.entries;
      const live = entries.filter((entry) => !entry.archivedAt);
      const archived = entries.filter((entry) => entry.archivedAt);
      const selected = entries.find((entry) => entry.id === selectedId) ?? null;

      const storedRef = useRef({ entryId: null, variantId: null, body: null });
      const draftRef = useRef(draft);
      draftRef.current = draft;
      useEffect(() => {
        if (!selected) return;
        const next = decideDraftSync({ prev: storedRef.current, draft: draftRef.current, entry: selected });
        storedRef.current = next.stored;
        setDraft(next.draft);
      }, [selectedId, data.rev]);

      const guard = async (fn) => {
        try {
          await fn();
          setNotice(null);
        } catch (error) {
          setNotice(error.message || String(error));
        }
      };

      const create = () => guard(async () => {
        const out = await runCommand({ type: 'createEntry', entry: newEntry });
        setNewEntry({ title: '', scene: '', body: '' });
        setCreating(false);
        setSelectedId(out.result.entryId);
      });

      const saveMeta = () => guard(() => runCommand({ type: 'updateEntry', entryId: selected.id, patch: { title: draft.title, scene: draft.scene } }));
      const saveVersion = async () => {
        setNotice(null);
        try {
          await runCommand({ type: 'editBody', entryId: selected.id, variantId: draft.variantId, text: draft.body });
          storedRef.current = { entryId: selected.id, variantId: draft.variantId, body: draft.body };
          const name = (selected.variants ?? []).find((item) => item.id === draft.variantId)?.name || runtime.t('palette.default');
          setNotice(runtime.t('manager.savedTo').replace('{name}', name));
        } catch (error) {
          setNotice(error.message || String(error));
        }
      };
      const switchVariant = (variant) => {
        const current = (selected.variants ?? []).find((item) => item.id === draft.variantId);
        const decision = decideVariantSwitch({
          draftVariantId: draft.variantId,
          draftBody: draft.body,
          variantId: variant.id,
          storedBody: currentTextOf(current),
          targetBody: currentTextOf(variant),
        });
        if (decision === 'reload') {
          const body = currentTextOf(variant);
          setDraft({ ...draft, variantId: variant.id, body });
          storedRef.current = { entryId: selected.id, variantId: variant.id, body };
        }
        if (decision === 'select') {
          // 正文相同，但选中目标必须真的切过去，否则接下来的保存仍写回原变体。
          setDraft((prev) => ({ ...prev, variantId: variant.id }));
          storedRef.current = { ...storedRef.current, entryId: selected.id, variantId: variant.id };
          setNotice(runtime.t('manager.switched').replace('{name}', variant.name || runtime.t('palette.default')));
        }
        if (decision === 'block') setNotice(runtime.t('manager.dirtyVariant'));
        return decision;
      };
      const addVariant = () => guard(async () => {
        const out = await runCommand({ type: 'addVariant', entryId: selected.id, name: variantName, text: draft.body });
        setVariantName('');
        // 新变体已带当前正文，视为已保存：同步库内快照，避免下一次 data.rev 变化把它当成未保存改动。
        storedRef.current = { entryId: selected.id, variantId: out.result.variantId, body: draft.body };
        setDraft((prev) => ({ ...prev, variantId: out.result.variantId }));
      });

      const importFile = async (file) => {
        const text = await file.text();
        let payload;
        try {
          payload = JSON.parse(text);
        } catch {
          setNotice('导入文件不是合法 JSON');
          return;
        }
        const conflict = conflictMode === 'copy' ? 'copy' : 'skip';
        await guard(async () => {
          const out = await runCommand({ type: 'importEntries', payload, conflict });
          setNotice(runtime.t('manager.imported')
            .replace('{added}', String(out.result.added))
            .replace('{skipped}', String(out.result.skipped))
            .replace('{renamed}', String(out.result.renamed)));
        });
      };

      const download = (name, text) => {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      };

      const exportFile = () => guard(async () => {
        const response = await fetch(`${API_BASE}/export`, { headers: { accept: 'application/json' } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        download(`prompt-palette-${stamp}.json`, JSON.stringify(payload, null, 2));
        setNotice(runtime.t('manager.exported').replace('{n}', String(payload.entries?.length ?? 0)));
      });

      const templateFile = () => {
        const payload = {
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          entries: [
            {
              title: '示例：第一性原理',
              scene: '通用',
              source: 'user',
              favorite: false,
              variants: [
                {
                  name: '',
                  versions: [
                    { text: '用第一性原理拆解这个问题：先列出不可再分的事实，再从事实重新推导结论。', effective: false, prevEffective: false },
                  ],
                },
              ],
            },
          ],
        };
        download('prompt-palette-template.json', JSON.stringify(payload, null, 2));
        setNotice(runtime.t('manager.importHint'));
      };

      const row = (entry) => h('button', {
        key: entry.id,
        type: 'button',
        className: `pp-manager__item${entry.id === selectedId ? ' pp-manager__item--active' : ''}`,
        onClick: () => setSelectedId(entry.id),
      },
        h('span', { className: 'pp-manager__item-title' }, entry.title),
        entry.archivedAt ? h(Badge, null, runtime.t('manager.archived')) : null,
      );

      const detail = selected ? h('div', { className: 'pp-manager__detail' },
        h('label', { className: 'pp-field' }, runtime.t('manager.title'),
          h('input', { className: 'pp-input', value: draft.title, onChange: (e) => editDraft({ title: e.target.value }) })),
        h('label', { className: 'pp-field' }, runtime.t('manager.scene'),
          h('input', { className: 'pp-input', value: draft.scene, onChange: (e) => editDraft({ scene: e.target.value }) })),
        h('label', { className: 'pp-field' }, runtime.t('manager.body'),
          h('textarea', { className: 'pp-input pp-input--body', value: draft.body, onChange: (e) => editDraft({ body: e.target.value }) })),
        h('div', { className: 'pp-actions' },
          notice ? h('div', { className: 'pp-message pp-message--inline' }, notice) : null,
          h('button', { type: 'button', className: 'pp-btn', onClick: saveMeta, disabled: data.readonly }, runtime.t('manager.saveMeta')),
          h('button', { type: 'button', className: `pp-btn${selected.favorite ? ' pp-btn--primary' : ''}`, onClick: () => guard(() => runCommand({ type: 'updateEntry', entryId: selected.id, patch: { favorite: !selected.favorite } })), disabled: data.readonly }, selected.favorite ? '★ 已收藏' : '☆ 收藏'),
          h('button', { type: 'button', className: 'pp-btn pp-btn--primary', onClick: saveVersion, disabled: data.readonly }, runtime.t('manager.save')),
          h('button', { type: 'button', className: 'pp-btn', onClick: () => guard(() => runCommand({ type: 'archiveEntry', entryId: selected.id })), disabled: data.readonly || selected.archivedAt !== null }, runtime.t('manager.archive')),
          h('button', { type: 'button', className: 'pp-btn', onClick: () => guard(() => runCommand({ type: 'restoreEntry', entryId: selected.id })), disabled: data.readonly || !selected.archivedAt }, runtime.t('manager.restore')),
          h('button', { type: 'button', className: 'pp-btn pp-btn--danger', onClick: () => { if (window.confirm('确认删除这条 Prompt？')) guard(() => { runCommand({ type: 'deleteEntry', entryId: selected.id }).then(() => { setSelectedId(null); }); }); }, disabled: data.readonly }, runtime.t('manager.delete')),
        ),
        h('div', { className: 'pp-section' }, h('div', { className: 'pp-section__title' }, runtime.t('manager.variant')),
          (selected.variants ?? []).map((variant) => {
            const version = variant.versions.find((item) => item.id === variant.currentVersionId);
            return h('div', { key: variant.id, className: `pp-variant${variant.id === draft.variantId ? ' pp-variant--active' : ''}` },
              h('button', { type: 'button', className: 'pp-link', onClick: () => switchVariant(variant) }, variant.name || runtime.t('palette.default')),
              variant.id === selected.defaultVariantId ? h(Badge, null, runtime.t('palette.default')) : h('button', { type: 'button', className: 'pp-link pp-link--muted', disabled: data.readonly, onClick: () => guard(() => runCommand({ type: 'setDefaultVariant', entryId: selected.id, variantId: variant.id })) }, runtime.t('manager.setDefault')),
              h('button', {
                type: 'button',
                className: `pp-toggle${version?.effective ? ' pp-toggle--on' : ''}`,
                disabled: data.readonly,
                onClick: () => guard(() => runCommand({ type: 'setEffective', entryId: selected.id, variantId: variant.id, effective: !version?.effective })),
              }, runtime.t('manager.effective')),
              version && !version.effective && version.prevEffective ? h(Badge, null, runtime.t('palette.formerEffective')) : null,
            );
          }),
          h('div', { className: 'pp-inline' },
            h('input', { className: 'pp-input', placeholder: runtime.t('manager.variant'), value: variantName, onChange: (e) => setVariantName(e.target.value) }),
            h('button', { type: 'button', className: 'pp-btn', onClick: addVariant, disabled: data.readonly }, runtime.t('manager.newVariant')),
          ),
        ),
        h('div', { className: 'pp-section' }, h('div', { className: 'pp-section__title' }, runtime.t('manager.versions')),
          (selected.variants ?? []).map((variant) => h('div', { key: `h:${variant.id}`, className: 'pp-history' },
            h('div', { className: 'pp-history__name' }, variant.name || runtime.t('palette.default')),
            [...variant.versions].reverse().map((version) => h('div', { key: version.id, className: `pp-history__row${version.id === variant.currentVersionId ? ' pp-history__row--current' : ''}` },
              h('span', { className: 'pp-history__time' }, new Date(version.createdAt).toLocaleString()),
              h('span', { className: 'pp-history__text' }, version.text.slice(0, 60)),
              version.effective ? h(Badge, { ok: true }, runtime.t('palette.effective')) : null,
              version.id === variant.currentVersionId ? null : h('button', { type: 'button', className: 'pp-link', disabled: data.readonly, onClick: () => guard(() => runCommand({ type: 'restoreVersion', entryId: selected.id, variantId: variant.id, versionId: version.id })) }, runtime.t('manager.restoreVersion')),
            )),
          )),
        ),
      ) : h('div', { className: 'pp-hint' }, runtime.t('manager.selectHint'));

      return h('div', { className: 'pp-manager' },
        h('div', { className: 'pp-manager__bar' },
          h('button', { type: 'button', className: 'pp-btn pp-btn--primary', onClick: () => setCreating((v) => !v), disabled: data.readonly }, runtime.t('manager.new')),
          h('button', { type: 'button', className: 'pp-btn', onClick: () => fileRef.current?.click(), disabled: data.readonly }, runtime.t('manager.import')),
          h('select', {
            className: 'pp-input pp-select',
            value: conflictMode,
            title: runtime.t('manager.conflict'),
            onChange: (e) => setConflictMode(e.target.value),
            style: { width: 'auto' },
          },
            h('option', { value: 'skip' }, runtime.t('manager.skip')),
            h('option', { value: 'copy' }, runtime.t('manager.copy')),
          ),
          h('button', { type: 'button', className: 'pp-btn', onClick: exportFile }, runtime.t('manager.export')),
          h('button', { type: 'button', className: 'pp-btn', onClick: templateFile }, runtime.t('manager.template')),
          h('input', { ref: fileRef, type: 'file', accept: 'application/json', style: { display: 'none' }, onChange: (e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; } }),
          data.readonly ? h('span', { className: 'pp-badge pp-badge--warn' }, runtime.t('palette.readonly').replace('{reason}', data.reason ?? '')) : null,
        ),
        creating ? h('div', { className: 'pp-create' },
          h('input', { className: 'pp-input', placeholder: runtime.t('manager.title'), value: newEntry.title, onChange: (e) => setNewEntry({ ...newEntry, title: e.target.value }) }),
          h('input', { className: 'pp-input', placeholder: runtime.t('manager.scene'), value: newEntry.scene, onChange: (e) => setNewEntry({ ...newEntry, scene: e.target.value }) }),
          h('textarea', { className: 'pp-input pp-input--body', placeholder: runtime.t('manager.body'), value: newEntry.body, onChange: (e) => setNewEntry({ ...newEntry, body: e.target.value }) }),
          h('button', { type: 'button', className: 'pp-btn pp-btn--primary', onClick: create }, runtime.t('manager.new')),
        ) : null,
        h('div', { className: 'pp-manager__body' },
          h('div', { className: 'pp-manager__list' },
            live.length === 0 && archived.length === 0 ? h('div', { className: 'pp-hint' }, runtime.t('manager.noEntries')) : null,
            live.map(row),
            archived.length ? h('div', { className: 'pp-section__title' }, runtime.t('manager.archived')) : null,
            archived.map(row),
          ),
          detail,
        ),
        h('div', { className: 'pp-syncwrap' },
          sync.lastAction === 'conflict'
            ? h('div', { className: 'pp-conflictbar' },
              h('span', { className: 'pp-conflictbar__text' },
                `本地 rev ${sync.conflictLocal ?? data.rev} / 远端 rev ${sync.conflictRemote ?? '?'}：${runtime.t('sync.resolveHint')}`),
              h('button', { type: 'button', className: 'pp-btn pp-btn--primary', onClick: () => resolveConflict('local'), disabled: syncBusy }, runtime.t('sync.keepLocal')),
              h('button', { type: 'button', className: 'pp-btn', onClick: () => resolveConflict('remote'), disabled: syncBusy }, runtime.t('sync.keepRemote')),
            )
            : null,
          syncOpen ? h('div', { className: 'pp-syncpanel' },
            h('div', { className: 'pp-section__title' }, runtime.t('sync.title')),
            h('div', { className: 'pp-sync__grid' },
              h('label', { className: 'pp-field' }, runtime.t('sync.backend'),
                h('select', {
                  className: 'pp-input pp-select',
                  value: syncForm.backend,
                  onChange: (e) => { setSyncForm({ ...syncForm, backend: e.target.value }); setGuideOpen(false); },
                },
                  h('option', { value: 'webdav' }, runtime.t('sync.backendWebdav')),
                  h('option', { value: 'gist' }, runtime.t('sync.backendGist')),
                )),
              syncForm.backend === 'gist'
                ? h('label', { className: 'pp-field' }, runtime.t('sync.token'),
                  h('input', {
                    className: 'pp-input',
                    type: 'password',
                    placeholder: sync.hasToken ? runtime.t('sync.tokenKeep') : 'ghp_...',
                    value: syncForm.token,
                    onChange: (e) => setSyncForm({ ...syncForm, token: e.target.value }),
                  }))
                : h('label', { className: 'pp-field' }, runtime.t('sync.user'),
                  h('input', { className: 'pp-input', value: syncForm.username, onChange: (e) => setSyncForm({ ...syncForm, username: e.target.value }) })),
              syncForm.backend === 'gist'
                ? h('label', { className: 'pp-field' }, runtime.t('sync.gistId'),
                  h('input', {
                    className: 'pp-input',
                    placeholder: runtime.t('sync.gistIdHint'),
                    value: syncForm.gistId,
                    onChange: (e) => setSyncForm({ ...syncForm, gistId: e.target.value }),
                  }))
                : h('label', { className: 'pp-field' }, runtime.t('sync.url'),
                  h('input', { className: 'pp-input', value: syncForm.baseUrl, onChange: (e) => setSyncForm({ ...syncForm, baseUrl: e.target.value }) })),
              syncForm.backend === 'gist'
                ? null
                : h('label', { className: 'pp-field' }, runtime.t('sync.password'),
                  h('input', {
                    className: 'pp-input',
                    type: 'password',
                    placeholder: sync.hasPassword ? runtime.t('sync.passwordKeep') : '',
                    value: syncForm.password,
                    onChange: (e) => setSyncForm({ ...syncForm, password: e.target.value }),
                  })),
              syncForm.backend === 'gist'
                ? null
                : h('label', { className: 'pp-field' }, runtime.t('sync.dir'),
                  h('input', { className: 'pp-input', value: syncForm.remoteDir, onChange: (e) => setSyncForm({ ...syncForm, remoteDir: e.target.value }) })),
            ),
            syncMessage ? h('div', { className: 'pp-message pp-message--inline' }, syncMessage) : null,
            h('div', { className: 'pp-guide' },
              h('button', {
                type: 'button',
                className: 'pp-link pp-link--muted',
                onClick: () => setGuideOpen(!guideOpen),
              }, guideOpen ? runtime.t('sync.guideHide') : runtime.t('sync.guideShow')),
              guideOpen
                ? h('ol', { className: 'pp-guide__list' },
                  ...(syncForm.backend === 'gist'
                    ? [
                      runtime.t('sync.guideGist1'),
                      runtime.t('sync.guideGist2'),
                      runtime.t('sync.guideGist3'),
                      runtime.t('sync.guideGist4'),
                    ]
                    : [
                      runtime.t('sync.guideDav1'),
                      runtime.t('sync.guideDav2'),
                      runtime.t('sync.guideDav3'),
                    ]).map((line, i) => h('li', { key: String(i) }, line)))
                : null,
            ),
            h('div', { className: 'pp-actions' },
              h('button', { type: 'button', className: 'pp-btn pp-btn--primary', onClick: saveSyncConfig, disabled: syncBusy }, runtime.t('sync.save')),
              h('button', { type: 'button', className: 'pp-btn', onClick: runSync, disabled: syncBusy || !sync.configured }, runtime.t('sync.run')),
              h('button', { type: 'button', className: 'pp-link pp-link--muted', onClick: () => setSyncOpen(false) }, runtime.t('sync.collapse')),
            ),
            h('div', { className: 'pp-hint pp-hint--tight' }, runtime.t('sync.conflictHint')),
          ) : null,
          h('div', { className: 'pp-syncbar' },
            h('span', { className: `pp-syncbar__dot${sync.configured ? ' pp-syncbar__dot--on' : ''}` }),
            h('span', { className: 'pp-syncbar__label' }, runtime.t('sync.title')),
            h('span', { className: 'pp-syncbar__state' },
              sync.configured
                ? `${sync.backend === 'gist' ? 'Gist' : 'WebDAV'} · ${runtime.t('sync.localRev')} ${data.rev} · ${sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleDateString() : runtime.t('sync.never')}`
                : runtime.t('sync.notConfigured')),
            h('button', { type: 'button', className: 'pp-link pp-link--muted', onClick: () => setSyncOpen(!syncOpen) },
              syncOpen ? runtime.t('sync.collapse') : runtime.t('sync.setup')),
          ),
        ),
      );
    }

    /* ------------------------------------------------------------------ */
    /* 样式                                                                */
    /* ------------------------------------------------------------------ */

    const CSS = `
.pp-panel{position:absolute;left:0;right:0;bottom:calc(100% + 8px);z-index:40;display:flex;flex-direction:column;max-height:46vh;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff));color:var(--dsw-alias-label-primary,#1b1b1f);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));border-radius:12px;box-shadow:var(--dsw-elevation-panel,0 12px 32px rgba(0,0,0,.18));overflow:hidden;font-size:13px}
.pp-panel__head{display:flex;gap:8px;align-items:center;padding:8px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.pp-input{box-sizing:border-box;width:100%;padding:5px 8px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));border-radius:6px;background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12.5px;outline:none}
.pp-input:focus{border-color:var(--dsw-alias-brand-primary,#3b7ddd);box-shadow:0 0 0 2px var(--dsw-focus-ring-color,rgba(59,125,221,.25))}
.pp-input--search{flex:1}
.pp-input--body{min-height:150px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;line-height:1.5}
.pp-list{overflow:auto;padding:4px;flex:1}
.pp-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;cursor:pointer}
.pp-row--active{background:var(--dsw-alias-interactive-bg-active,rgba(59,125,221,.16))}
.pp-row--variant{padding-left:22px;font-size:12px}
.pp-row__main{flex:1;min-width:0}
.pp-row__title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pp-row__sub{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.55));font-size:11px}
.pp-scene{opacity:.9}
.pp-usage{opacity:.85}
.pp-count{font-size:11px;color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.55))}
.pp-badge{display:inline-block;padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-3,rgba(0,0,0,.07));color:var(--dsw-alias-label-secondary,inherit);font-size:11px;line-height:18px}
.pp-badge--ok{background:var(--dsw-alias-state-success-tertiary,rgba(31,157,85,.16));color:var(--dsw-alias-state-success-primary,#1f7a45)}
.pp-badge--warn{background:var(--dsw-alias-state-warn-tertiary,rgba(214,140,20,.18));color:var(--dsw-alias-state-warn-label,#8a5a00)}
.pp-panel__foot{padding:6px 10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));font-size:11px;color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.55))}
.pp-message{margin:0 8px 6px;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-state-warn-tertiary,rgba(214,140,20,.14));color:var(--dsw-alias-state-warn-label,inherit);font-size:12px}
.pp-message--inline{margin:0;flex-basis:100%}
.pp-hint{padding:12px;color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.5));font-size:12px}
.pp-hint--tight{padding:0;font-size:11px;line-height:1.45}
.pp-toolbar-button{height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:transparent;color:inherit;font-size:12px;cursor:pointer}
.pp-toolbar-button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.pp-manager{display:flex;flex-direction:column;height:100%;min-height:0;font-size:13px;color:var(--dsw-alias-label-primary,#1b1b1f);position:relative}
.pp-manager__bar{position:sticky;top:0;z-index:3;display:flex;gap:6px;align-items:center;padding:8px 10px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff));border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));flex-wrap:wrap}
.pp-btn{display:inline-block;padding:4px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12px;cursor:pointer;text-decoration:none}
.pp-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.pp-btn:disabled{opacity:.45;cursor:default}
.pp-btn--primary{background:var(--dsw-alias-button-primary-fill,#3b7ddd);border-color:var(--dsw-alias-button-primary-fill,#3b7ddd);color:var(--dsw-alias-label-primary-foreground,#fff)}
.pp-btn--primary:hover{background:var(--dsw-alias-button-primary-hover,#2f6ec9)}
.pp-btn--danger{color:var(--dsw-alias-state-error-primary,#b3261e);border-color:var(--dsw-alias-state-error-primary,rgba(179,38,30,.4))}
.pp-manager__body{display:flex;flex:1;min-height:0}
.pp-manager__list{width:190px;flex:0 0 190px;border-right:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));overflow:auto;padding:4px 6px}
.pp-manager__item{display:flex;flex-direction:column;align-items:flex-start;gap:0;width:100%;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12.5px;line-height:1.35;text-align:left;cursor:pointer}
.pp-manager__item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.pp-manager__item--active{background:var(--dsw-alias-interactive-bg-active,rgba(59,125,221,.16))}
.pp-manager__item-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.pp-manager__detail{flex:1;min-width:0;overflow:auto;padding:10px 12px 14px;display:flex;flex-direction:column;gap:10px}
.pp-field{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--dsw-alias-label-secondary,inherit)}
.pp-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.pp-section{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));padding-top:8px;display:flex;flex-direction:column;gap:6px}
.pp-section__title{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--dsw-alias-label-caption,rgba(0,0,0,.55));margin-top:4px}
.pp-syncwrap{position:relative;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.pp-conflictbar{display:flex;align-items:center;gap:6px;padding:8px 10px;background:var(--dsw-alias-state-warn-tertiary,rgba(214,140,20,.14));color:var(--dsw-alias-state-warn-label,inherit);font-size:11.5px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));flex-wrap:wrap}
.pp-conflictbar__text{flex:1;min-width:120px;line-height:1.4}
.pp-syncbar{display:flex;align-items:center;gap:6px;padding:7px 10px;font-size:11.5px;color:var(--dsw-alias-label-secondary,inherit);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff))}
.pp-syncbar__dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-border-l2,rgba(0,0,0,.2));flex:none}
.pp-syncbar__dot--on{background:var(--dsw-alias-state-success-primary,#1f9d55)}
.pp-syncbar__label{font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
.pp-syncbar__state{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-caption,rgba(0,0,0,.5))}
.pp-syncpanel{position:absolute;left:8px;right:8px;bottom:calc(100% + 6px);z-index:6;display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));border-radius:10px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff));box-shadow:var(--dsw-elevation-panel,0 12px 32px rgba(0,0,0,.18));max-height:70vh;overflow:auto}
.pp-sync__grid{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.pp-guide{display:flex;flex-direction:column;gap:4px}
.pp-guide__list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:3px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,inherit)}
.pp-variant{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:4px 0}
.pp-variant--active .pp-link{font-weight:700}
.pp-link{border:0;background:transparent;color:var(--dsw-alias-link,#3b7ddd);font:inherit;font-size:12px;cursor:pointer;padding:0;text-decoration:underline}
.pp-link--muted{color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.45))}
.pp-toggle{padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));background:transparent;color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:11px;cursor:pointer}
.pp-toggle--on{background:var(--dsw-alias-state-success-tertiary,rgba(31,157,85,.16));border-color:var(--dsw-alias-state-success-primary,rgba(31,157,85,.4));color:var(--dsw-alias-state-success-primary,#1f7a45)}
.pp-inline{display:flex;gap:6px}
.pp-history{display:flex;flex-direction:column;gap:2px;margin-bottom:6px}
.pp-history__name{font-size:11px;color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.55))}
.pp-history__row{display:flex;gap:8px;align-items:center;font-size:11px;padding:2px 4px;border-radius:6px}
.pp-history__row--current{background:var(--dsw-alias-interactive-bg-active,rgba(59,125,221,.12))}
.pp-history__time{color:var(--dsw-alias-label-caption,rgba(0,0,0,.5));white-space:nowrap}
.pp-history__text{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,inherit)}
.pp-create{display:flex;flex-direction:column;gap:6px;padding:10px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
`;

    /* ------------------------------------------------------------------ */
    /* 注册                                                                */
    /* ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'locale', 'sessions', 'sidebarRightTabs', 'shortcuts'],
      __internals: { decideVariantSwitch, decideDraftSync, currentTextOf, defaultVariantOf },
      apply(ctx) {
        runtime.ctx = ctx;
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'prompt-palette: dictionaries');
        runtime.t = ctx.locale.bind(NS);

        ctx.effect(() => {
          const style = document.createElement('style');
          style.dataset.pluginCss = 'dsh-prompt-palette';
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => style.remove();
        }, 'prompt-palette: styles');

        ctx.effect(() => ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'prompt-palette',
          order: 40,
          locale: NS,
        }, PaletteOverlay)), 'prompt-palette: overlay slot');

        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'prompt-palette-button',
          order: 40,
          locale: NS,
        }, PromptButton)), 'prompt-palette: toolbar button');

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          multiple: false,
          priority: 'extension',
          keepMounted: true,
          title: () => runtime.t('manager.tab'),
          guide: [{ id: 'new', order: 40, title: () => runtime.t('manager.guide.title'), description: () => runtime.t('manager.guide.description') }],
        }), 'prompt-palette: tab type');

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, Manager)), 'prompt-palette: manager body');

        ctx.effect(() => {
          const shortcuts = ctx.get?.('shortcuts');
          if (!shortcuts?.observeFixedInput) return undefined;
          return shortcuts.observeFixedInput((input) => {
            if (input.type !== 'keydown') return;
            const { gesture, context } = input;
            if (context.target === null || context.target === undefined) return;
            const target = context.target;
            if (gesture.code === 'Escape' && paletteStore.get().open) {
              input.consume();
              closePalette();
              return;
            }
            if (gesture.code !== 'Tab' || gesture.repeat || gesture.composing || gesture.defaultPrevented
              || gesture.control || gesture.alt || gesture.shift || gesture.meta || context.modal !== null) return;
            const occurrence = target.closest?.('[data-conversation-session]');
            const region = target.closest?.('[data-conversation-region]');
            if (!occurrence || !region || !occurrence.contains(region)) return;
            if (region.dataset.conversationRegion !== 'composer') return;
            if (target.closest('[data-approval-key], iframe, .xterm, [inert]')) return;
            const sessionId = occurrence.dataset.conversationSession;
            if (!sessionId) return;
            const snapshot = shellFor(sessionId)?.draftSnapshot;
            if (!snapshot) return;
            if (snapshot.text !== '' || snapshot.command) return;
            input.consume();
            openPalette(sessionId);
          });
        }, 'prompt-palette: tab key');

        loadState().catch(() => {});
      },
    };
  },
});

