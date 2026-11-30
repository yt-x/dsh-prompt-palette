/**
 * 客户端界面级验收：用最小 React 桩把 client.js 加载起来，直接调用注册的组件，
 * 断言面板开关、鼠标右键展开变体与变体正文插入。
 */
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import { pathToFileURL, fileURLToPath } from 'node:url';

const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } };
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}];
  },
  useMemo(fn) { return fn(); },
  useRef(value) { return { current: value ?? null }; },
  useEffect() {},
  useCallback(fn) { return fn; },
  useSyncExternalStore(_sub, get) { return get(); },
};

const captured = { components: {}, tabs: [], listener: null };
let server = { ok: true, rev: 0, entries: [], readonly: false };

globalThis.window = {
  __ModuleLoader__: {
    load({ factory }) {
      const mod = factory((name) => {
        if (name === 'react') return React;
        throw new Error(`unexpected require: ${name}`);
      });
      globalThis.__clientModule = mod;
    },
  },
};

globalThis.document = {
  createElement: () => ({ dataset: {}, remove() {}, appendChild() {}, set textContent(v) {} }),
  head: { appendChild() {} },
  addEventListener() {},
  removeEventListener() {},
  querySelectorAll: () => [],
  body: {},
};

globalThis.fetch = async (url, init) => {
  const path = String(url);
  if (path.endsWith('/state')) return { ok: true, status: 200, json: async () => server };
  if (path.endsWith('/command')) {
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: server.rev + 1 }) };
  }
  return { ok: true, status: 200, json: async () => ({ ok: true }) };
};
globalThis.requestAnimationFrame = (fn) => fn();
globalThis.confirm = () => false;
globalThis.Blob = class {};
globalThis.URL.createObjectURL ??= () => 'blob:';
globalThis.URL.revokeObjectURL ??= () => {};

const ctx = {
  effect(fn) { return fn(); },
  locale: { register() {}, bind: () => (key) => key },
  slots: {
    inject(_name, fn) { fn(); return () => {}; },
    register(opts, Component) {
      captured.components[opts.id ?? opts.key ?? opts.name] = Component;
      return () => {};
    },
  },
  sidebarRightTabs: { register(opts) { captured.tabs.push(opts); return () => {}; } },
  get(name) {
    return name === 'shortcuts'
      ? { observeFixedInput: (listener) => { captured.listener = listener; return () => {}; } }
      : undefined;
  },
  sessions: {
    scope() {
      return {
        get: () => ({ input: { shell: () => ({ draftSnapshot: { text: '', references: [] }, focus() {} }) } }),
      };
    },
  },
};

await import(pathToFileURL(fileURLToPath(new URL('../client.js', import.meta.url))).href);
const mod = globalThis.__clientModule;
assert.ok(mod, 'client.js 未注册模块');
mod.apply(ctx);

const overlay = captured.components['prompt-palette'];
const button = captured.components['prompt-palette-button'];
assert.ok(overlay && button, '面板与工具栏按钮未注册');

function keyNode(region = 'composer') {
  return {
    closest(selector) {
      if (selector === '[data-conversation-session]') return { dataset: { conversationSession: 's1' }, contains: () => true };
      if (selector === '[data-conversation-region]') return { dataset: { conversationRegion: region }, contains: () => true };
      return null;
    },
  };
}

function press({ code = 'Tab', draftText = '', region = 'composer' } = {}) {
  let consumed = false;
  captured.listener({
    type: 'keydown',
    gesture: { code, repeat: false, composing: false, defaultPrevented: false, control: false, alt: false, shift: false, meta: false },
    context: { region: 'editable', modal: null, target: keyNode(region) },
    consume: () => { consumed = true; },
  });
  return consumed;
}

function entryFixture(extra = {}) {
  return {
    id: 'e1',
    title: '第一性原理',
    scene: '通用',
    source: 'user',
    favorite: false,
    usage: { count: 0, log: [] },
    defaultVariantId: 'v1',
    variants: [
      { id: 'v1', name: '', currentVersionId: 'x1', versions: [{ id: 'x1', text: '原版正文', createdAt: '2026-01-01T00:00:00.000Z', effective: false, prevEffective: false }] },
      { id: 'v2', name: '优化版', currentVersionId: 'x2', versions: [{ id: 'x2', text: '变体正文', createdAt: '2026-01-02T00:00:00.000Z', effective: false, prevEffective: false }] },
    ],
    ...extra,
  };
}

function actions() {
  const calls = { inserted: [] };
  return {
    calls,
    inputActions: {
      captureInsertion: () => ({ start: 0, end: 0, draftRev: 1 }),
      insertText: (text, span) => { calls.inserted.push({ text, span }); return true; },
    },
  };
}

function childNodes(node) {
  if (Array.isArray(node)) return node;
  const kids = node?.props?.children;
  return Array.isArray(kids) ? kids : kids ? [kids] : [];
}

function nodeWithClass(node, cls) {
  if (Array.isArray(node)) {
    for (const kid of node) {
      const hit = nodeWithClass(kid, cls);
      if (hit) return hit;
    }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  const className = node.props?.className;
  if (typeof className === 'string' && className.split(/\s+/).includes(cls)) return node;
  for (const kid of childNodes(node)) {
    const hit = nodeWithClass(kid, cls);
    if (hit) return hit;
  }
  return null;
}

function countClass(node, cls) {
  if (Array.isArray(node)) return node.reduce((total, kid) => total + countClass(kid, cls), 0);
  if (!node || typeof node !== 'object') return 0;
  const className = node.props?.className;
  let total = typeof className === 'string' && className.split(/\s+/).includes(cls) ? 1 : 0;
  for (const kid of childNodes(node)) total += countClass(kid, cls);
  return total;
}

function renderOverlay(inputActions) {
  return overlay({ sessionId: 's1', inputActions });
}

async function openWithEntries(entries) {
  server = { ok: true, rev: 1, entries, readonly: false };
  const opened = press({ code: 'Tab', draftText: '' });
  assert.equal(opened, true, '空草稿按 Tab 应打开面板');
  await new Promise((resolve) => setTimeout(resolve, 0));
  return renderOverlay(actions().inputActions);
}

beforeEach(() => {
  server = { ok: true, rev: 0, entries: [], readonly: false };
  press({ code: 'Escape' });
});

test('工具栏按钮是开关：点两次回到关闭态', async () => {
  const entries = [entryFixture()];
  server = { ok: true, rev: 1, entries, readonly: false };
  const first = button({ sessionId: 's1' });
  first.props.onClick({ preventDefault() {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.notEqual(renderOverlay(actions().inputActions), null, '第一次点击应打开面板');

  button({ sessionId: 's1' }).props.onClick({ preventDefault() {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(renderOverlay(actions().inputActions), null, '第二次点击应关闭面板');
});

test('条目右键展开变体，点击变体插入该变体正文', async () => {
  const panel = await openWithEntries([entryFixture()]);
  assert.notEqual(panel, null, '面板应已打开');
  const entryRow = nodeWithClass(panel, 'pp-row');
  assert.ok(entryRow, '应有条目行');
  assert.equal(typeof entryRow.props.onContextMenu, 'function', '条目行应支持鼠标右键');

  // 真实浏览器右键会先派发 button=2 的 mousedown：这一步绝不能触发插入。
  const rightSpy = actions();
  const rightPanel = renderOverlay(rightSpy.inputActions);
  const rightRow = nodeWithClass(rightPanel, 'pp-row');
  rightRow.props.onMouseDown({ preventDefault() {}, button: 2 });
  assert.equal(rightSpy.calls.inserted.length, 0, '右键 mousedown 不应插入正文');
  assert.notEqual(renderOverlay(rightSpy.inputActions), null, '右键 mousedown 后面板仍应打开');

  let prevented = false;
  rightRow.props.onContextMenu({ preventDefault: () => { prevented = true; }, stopPropagation() {}, button: 2 });
  assert.equal(prevented, true, '右键应阻止宿主上下文菜单');

  const expanded = renderOverlay(actions().inputActions);
  assert.equal(countClass(expanded, 'pp-row--variant'), 2, '右键后应展开两个变体行');

  const spy = actions();
  const variantRow = [...collect(renderOverlay(spy.inputActions), 'pp-row--variant')][1];
  variantRow.props.onMouseDown({ preventDefault() {}, button: 0 });
  assert.equal(spy.calls.inserted.length, 1, '点击变体应触发一次插入');
  assert.equal(spy.calls.inserted[0].text, '变体正文', '插入内容应来自所选变体而不是原版');
});

test('管理页同步不让已选变体被拨回默认变体', () => {
  const sync = mod.__internals.decideDraftSync;
  const entry = entryFixture();
  // 1) 用户已选中 v2：库内 rev 变化后仍应停留在 v2
  const after = sync({
    prev: { entryId: 'e1', variantId: 'v2', body: '变体正文' },
    draft: { title: '第一性原理', scene: '通用', body: '变体正文', variantId: 'v2' },
    entry,
  });
  assert.equal(after.draft.variantId, 'v2', '已选变体不得被拨回默认变体');
  assert.equal(after.draft.body, '变体正文', '正文应保持所选变体内容');

  // 2) 正在编辑：保留正文与所选变体
  const editing = sync({
    prev: { entryId: 'e1', variantId: 'v2', body: '变体正文' },
    draft: { title: '第一性原理', scene: '通用', body: '还没保存的新正文', variantId: 'v2' },
    entry,
  });
  assert.equal(editing.draft.variantId, 'v2', '编辑中不得切换变体');
  assert.equal(editing.draft.body, '还没保存的新正文', '编辑中不得覆盖正文');

  // 3) 换条目：回到新条目的默认变体
  const other = { ...entryFixture(), id: 'e2', defaultVariantId: 'v1' };
  const switched = sync({
    prev: { entryId: 'e1', variantId: 'v2', body: '变体正文' },
    draft: { title: '第一性原理', scene: '通用', body: '变体正文', variantId: 'v2' },
    entry: other,
  });
  assert.equal(switched.draft.variantId, 'v1', '切换条目应载入新条目默认变体');
});

test('管理页切换变体：未保存正文不被静默覆盖', () => {
  const decide = mod.__internals.decideVariantSwitch;
  assert.equal(
    decide({ draftVariantId: 'v2', draftBody: '改过的正文', variantId: 'v2', storedBody: '变体正文' }),
    'keep',
    '点击当前已选变体应保留草稿',
  );
  assert.equal(
    decide({ draftVariantId: 'v1', draftBody: '正在编辑', variantId: 'v2', storedBody: '原版正文' }),
    'block',
    '有未保存修改时切到别的变体应被拒绝（草稿保持不变）',
  );
  assert.equal(
    decide({ draftVariantId: 'v1', draftBody: '原版正文', variantId: 'v2', storedBody: '原版正文', targetBody: '变体正文' }),
    'reload',
    '草稿与库内一致时应载入目标变体正文',
  );
  assert.equal(
    decide({ draftVariantId: 'v1', draftBody: '原版正文', variantId: 'v2', storedBody: '原版正文', targetBody: '原版正文' }),
    'select',
    '两个变体正文相同时也要真正切到目标变体，而不是像没反应',
  );
});

function collect(node, cls, out = []) {
  if (Array.isArray(node)) {
    for (const kid of node) collect(kid, cls, out);
    return out;
  }
  if (!node || typeof node !== 'object') return out;
  const className = node.props?.className;
  if (typeof className === 'string' && className.split(/\s+/).includes(cls)) out.push(node);
  for (const kid of childNodes(node)) collect(kid, cls, out);
  return out;
}



