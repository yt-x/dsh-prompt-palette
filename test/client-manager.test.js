/**
 * 管理页状态级验收：自带最小 React hooks 运行时（useState/useRef/useEffect 有真实状态），
 * 复现“点变体名没有反应 / 保存写错变体”这类只有真实交互才暴露的问题。
 */
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import { pathToFileURL, fileURLToPath } from 'node:url';

/* ------------------------------------------------------------------ */
/* 最小 hooks 运行时                                                   */
/* ------------------------------------------------------------------ */

let hooks = null;

function createRuntime(Component) {
  const slots = [];
  let props = {};
  let dirty = false;

  function renderOnce() {
    let index = 0;
    const effects = [];
    dirty = false;
    hooks = {
      useState(initial) {
        const at = index++;
        if (slots[at]?.kind !== 'state') slots[at] = { kind: 'state', value: typeof initial === 'function' ? initial() : initial };
        const slot = slots[at];
        const set = (next) => {
          const value = typeof next === 'function' ? next(slot.value) : next;
          if (value === slot.value) return;
          slot.value = value;
          dirty = true;
        };
        return [slot.value, set];
      },
      useRef(initial) {
        const at = index++;
        if (slots[at]?.kind !== 'ref') slots[at] = { kind: 'ref', current: initial };
        return slots[at];
      },
      useEffect(fn, deps) {
        const at = index++;
        const prev = slots[at]?.kind === 'effect' ? slots[at] : null;
        const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((item, i) => item !== prev.deps[i]);
        slots[at] = { kind: 'effect', deps: deps ? [...deps] : null };
        if (changed) effects.push(fn);
      },
      useMemo(fn) { index += 1; return fn(); },
      useCallback(fn) { index += 1; return fn; },
      useSyncExternalStore(_sub, get) { index += 1; return get(); },
    };
    const tree = Component(props);
    for (const fn of effects) fn();
    return tree;
  }

  return {
    setProps(next) { props = next; },
    render(nextProps) {
      if (nextProps) props = nextProps;
      let tree = renderOnce();
      let guard = 0;
      while (dirty && guard < 50) {
        tree = renderOnce();
        guard += 1;
      }
      return tree;
    },
  };
}

const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } };
  },
  useState(initial) { return hooks.useState(initial); },
  useRef(initial) { return hooks.useRef(initial); },
  useEffect(fn, deps) { return hooks.useEffect(fn, deps); },
  useMemo(fn) { return hooks.useMemo(fn); },
  useCallback(fn) { return hooks.useCallback(fn); },
  useSyncExternalStore(sub, get) { return hooks.useSyncExternalStore(sub, get); },
};

/* ------------------------------------------------------------------ */
/* 宿主桩                                                              */
/* ------------------------------------------------------------------ */

const captured = { components: {} };
let server = { ok: true, rev: 0, entries: [], readonly: false };
let syncStatus = { ok: true, configured: false };
const posted = [];

globalThis.window = {
  confirm: () => false,
  __ModuleLoader__: {
    load({ factory }) {
      globalThis.__clientModule = factory((name) => {
        if (name === 'react') return React;
        throw new Error(`unexpected require: ${name}`);
      });
    },
  },
};

globalThis.document = {
  createElement: () => ({ dataset: {}, remove() {}, appendChild() {}, click() {}, set textContent(v) {} }),
  head: { appendChild() {} },
  body: { appendChild() {} },
  addEventListener() {},
  querySelectorAll: () => [],
};

globalThis.fetch = async (url, init) => {
  const path = String(url);
  if (path.endsWith('/state')) return { ok: true, status: 200, json: async () => server };
  if (path.endsWith('/command')) {
    posted.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: server.rev + 1, result: {} }) };
  }
  if (path.endsWith('/sync/config')) {
    posted.push({ syncConfig: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ ok: true, configured: true, hasPassword: true, baseRev: null }) };
  }
  if (path.endsWith('/sync/run')) {
    posted.push({ syncRun: true });
    return { ok: true, status: 200, json: async () => ({ ok: true, action: 'in-sync', message: '一致' }) };
  }
  if (path.endsWith('/sync/resolve')) {
    posted.push({ syncResolve: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ ok: true, action: 'push', message: '已保留本地' }) };
  }
  if (path.endsWith('/sync')) {
    return { ok: true, status: 200, json: async () => syncStatus };
  }
  return { ok: true, status: 200, json: async () => ({ ok: true }) };
};
globalThis.requestAnimationFrame = (fn) => fn();
globalThis.Blob = class {};
globalThis.URL.createObjectURL ??= () => 'blob:';
globalThis.URL.revokeObjectURL ??= () => {};

const ctx = {
  effect(fn) { return fn(); },
  locale: { register() {}, bind: () => (key) => key },
  slots: {
    inject(_name, fn) { fn(); return () => {}; },
    register(opts, Component) { captured.components[opts.id ?? opts.key ?? opts.name] = Component; return () => {}; },
  },
  sidebarRightTabs: { register() { return () => {}; } },
  get() { return undefined; },
  sessions: { scope() { return { get: () => ({ input: { shell: () => ({ draftSnapshot: { text: '', references: [] }, focus() {} }) } }) }; } },
};

await import(pathToFileURL(fileURLToPath(new URL('../client.js', import.meta.url))).href);
const mod = globalThis.__clientModule;
mod.apply(ctx);
const Manager = captured.components['dsh-prompt-palette'];
assert.ok(Manager, '管理页组件未注册');

/* ------------------------------------------------------------------ */
/* 组件树工具                                                          */
/* ------------------------------------------------------------------ */

function childNodes(node) {
  if (Array.isArray(node)) return node;
  const kids = node?.props?.children;
  return Array.isArray(kids) ? kids : kids ? [kids] : [];
}

function collect(node, predicate, out = []) {
  if (Array.isArray(node)) { for (const kid of node) collect(kid, predicate, out); return out; }
  if (!node || typeof node !== 'object') return out;
  if (predicate(node)) out.push(node);
  for (const kid of childNodes(node)) collect(kid, predicate, out);
  return out;
}

const byClass = (cls) => (node) => {
  const value = node.props?.className;
  return typeof value === 'string' && value.split(/\s+/).includes(cls);
};
const byText = (text) => (node) => node.props?.children === text;

/** 找到可点击且子树里含指定文案的最近节点（按钮里常套了一层 span）。 */
function clickableWithText(text) {
  return (node) => {
    if (typeof node.props?.onClick !== 'function') return false;
    return collect(node, byText(text)).length > 0;
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function entryFixture() {
  return {
    id: 'e1',
    title: '第一性原理定位本质原因',
    scene: '通用',
    source: 'user',
    favorite: false,
    archivedAt: null,
    usage: { count: 0, log: [] },
    defaultVariantId: 'v1',
    variants: [
      { id: 'v1', name: '', currentVersionId: 'x1', versions: [{ id: 'x1', text: '原版正文', createdAt: '2026-01-01T00:00:00.000Z', effective: false, prevEffective: false }] },
      { id: 'v2', name: '优化版', currentVersionId: 'x2', versions: [{ id: 'x2', text: '变体正文', createdAt: '2026-01-02T00:00:00.000Z', effective: false, prevEffective: false }] },
    ],
  };
}

function mountManager() {
  const runtime = createRuntime(Manager);
  let tree = runtime.render({});
  const refresh = async () => { await tick(); tree = runtime.render(); return tree; };
  return {
    get tree() { return tree; },
    refresh,
    render() { tree = runtime.render(); return tree; },
    click(predicate) {
      tree = runtime.render();
      const node = collect(tree, predicate)[0];
      assert.ok(node, '找不到要点击的节点');
      node.props.onClick?.({ preventDefault() {}, currentTarget: {} });
      tree = runtime.render();
      return node;
    },
    setBody(value) {
      tree = runtime.render();
      bodyTextarea(tree).props.onChange({ target: { value } });
      tree = runtime.render();
    },
  };
}

function bodyTextarea(tree) {
  return collect(tree, (node) => node.type === 'textarea')[0];
}

function notices(tree) {
  return collect(tree, (node) => {
    const cls = node.props?.className;
    return typeof cls === 'string' && cls.split(' ').includes('pp-message');
  });
}

beforeEach(() => {
  posted.length = 0;
  syncStatus = { ok: true, configured: false };
  server = { ok: true, rev: 1, entries: [entryFixture()], readonly: false };
});

/* ------------------------------------------------------------------ */
/* 用例                                                                */
/* ------------------------------------------------------------------ */

test('点变体名切换正文，并能保存到该变体', async () => {
  const page = mountManager();
  await page.refresh();

  page.click(clickableWithText('第一性原理定位本质原因'));
  assert.equal(bodyTextarea(page.tree)?.props?.value, '原版正文', '初始应显示默认变体正文');

  page.click(clickableWithText('优化版'));
  assert.equal(bodyTextarea(page.tree)?.props?.value, '变体正文', '点变体名后正文应切换为该变体正文');

  // 编辑并保存
  page.setBody('新写的正文');
  page.click(clickableWithText('manager.save'));
  await page.refresh();

  const saved = posted.filter((item) => item.command?.type === 'editBody');
  assert.equal(saved.length, 1, '应发出一次 editBody');
  assert.equal(saved[0].command.variantId, 'v2', '保存必须写进所选变体，而不是默认变体');
  assert.equal(saved[0].command.text, '新写的正文', '保存内容应是编辑后的正文');
});

test('提示只出现一处，用户继续编辑后立即消失', async () => {
  const page = mountManager();
  await page.refresh();
  page.click(clickableWithText('第一性原理定位本质原因'));

  page.setBody('改一版');
  page.click(clickableWithText('manager.save'));
  await page.refresh();
  assert.equal(notices(page.tree).length, 1, '提示只应渲染一处，不能同时出现在顶部和操作区');

  page.setBody('再改一版');
  assert.equal(notices(page.tree).length, 0, '用户继续编辑后提示应消失');
});

test('库内 rev 变化后仍停留在所选变体', async () => {
  const page = mountManager();
  await page.refresh();
  page.click(clickableWithText('第一性原理定位本质原因'));
  await page.refresh();
  page.click(clickableWithText('优化版'));
  await page.refresh();

  server = { ok: true, rev: 9, entries: [entryFixture()], readonly: false };
  await page.refresh();
  assert.equal(bodyTextarea(page.tree)?.props?.value, '变体正文', 'rev 变化不得把正文拨回默认变体');
});





test('同步设置：保存配置会把地址与账号提交给宿主', async () => {
  const page = mountManager();
  await page.refresh();
  page.click(clickableWithText('sync.save'));
  await page.refresh();

  const saved = posted.filter((item) => item.syncConfig)[0];
  assert.ok(saved, '应提交一次同步配置');
  assert.equal(saved.syncConfig.baseUrl, 'https://dav.jianguoyun.com/dav', '默认填入坚果云地址');
  assert.equal(saved.syncConfig.remoteDir, '/dsh-prompt-palette');
});

test('同步设置：未配置时“立即同步”不可点', async () => {
  const page = mountManager();
  await page.refresh();
  const run = collect(page.tree, (node) => typeof node.props?.children === 'string' && node.props.children === 'sync.run')[0];
  assert.ok(run, '应渲染立即同步按钮');
  assert.equal(run.props.disabled, true, '未配置同步时按钮应禁用');
});

test('同步配置默认收起，点配置才展开', async () => {
  syncStatus = { ok: true, configured: true, backend: 'webdav', baseRev: 41, lastSyncAt: null, hasPassword: true };
  const page = mountManager();
  await page.refresh();

  const panels = () => collect(page.tree, byClass('pp-syncpanel'));
  assert.equal(panels().length, 0, '已配置时不应常驻显示配置表单');
  assert.ok(collect(page.tree, byClass('pp-syncbar')).length === 1, '底部应保留一行状态');

  page.click(clickableWithText('sync.setup'));
  assert.equal(collect(page.tree, byClass('pp-syncpanel')).length, 1, '点配置后应展开面板');

  page.click(clickableWithText('sync.collapse'));
  assert.equal(collect(page.tree, byClass('pp-syncpanel')).length, 0, '收起后应隐藏面板');
});

test('未配置同步时自动展开配置表单', async () => {
  syncStatus = { ok: true, configured: false };
  const page = mountManager();
  await page.refresh();
  assert.equal(collect(page.tree, byClass('pp-syncpanel')).length, 1, '首次使用应直接显示配置项');
});

test('同步指引按后端显示对应步骤', async () => {
  const page = mountManager();
  await page.refresh();

  page.click(clickableWithText('sync.guideShow'));
  const webdavSteps = collect(page.tree, (node) => node.type === 'li').map((n) => n.props.children);
  assert.ok(webdavSteps.includes('sync.guideDav1'), 'WebDAV 后端应显示坚果云应用密码步骤');

  const select = collect(page.tree, (node) => node.type === 'select' && node.props.value === 'webdav')[0];
  select.props.onChange({ target: { value: 'gist' } });
  page.render();
  assert.equal(collect(page.tree, (node) => node.type === 'li').length, 0, '切换后端后指引应收起');

  page.click(clickableWithText('sync.guideShow'));
  const gistSteps = collect(page.tree, (node) => node.type === 'li').map((n) => n.props.children);
  assert.ok(gistSteps.includes('sync.guideGist1'), 'Gist 后端应显示 Token 获取步骤');
});

test('冲突时显示保留本地/保留远端按钮，点击提交选择', async () => {
  syncStatus = { ok: true, configured: true, backend: 'webdav', lastAction: 'conflict', conflictLocal: 72, conflictRemote: 56, baseRev: 53 };
  const page = mountManager();
  await page.refresh();

  assert.ok(collect(page.tree, byClass('pp-conflictbar')).length === 1, '冲突时应显示冲突条');
  page.click(clickableWithText('sync.keepLocal'));
  await page.refresh();
  const call = posted.filter((item) => item.syncResolve)[0];
  assert.ok(call, '应提交一次冲突处理');
  assert.equal(call.syncResolve.choice, 'local');

  page.click(clickableWithText('sync.keepRemote'));
  await page.refresh();
  const calls = posted.filter((item) => item.syncResolve);
  assert.equal(calls.length, 2, '保留远端也应提交');
  assert.equal(calls[1].syncResolve.choice, 'remote');
});
