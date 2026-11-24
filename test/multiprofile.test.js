import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(here, '..', 'index.js');

function runProfile(dshHome, script) {
  const full = `import { LibraryStore } from ${JSON.stringify(new URL(`file:///${entry.replace(/\\/g, '/')}`).href)};\n${script}`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', full], {
    env: { ...process.env, DSH_HOME: dshHome },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, `子进程失败: ${result.stderr || result.stdout}`);
  return JSON.parse(result.stdout.trim().split('\n').pop());
}

test('AC-18 同一 DSH_HOME 下第二个 Profile 读到同一库且不覆盖', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-multiprofile-'));
  const file = path.join(home, 'storages', 'prompt-palette', 'library.json');

  // Profile A：干净 DSH_HOME 首次打开，写入一条。
  const a = runProfile(home, `
    const store = new LibraryStore();
    store.open();
    const written = store.run({ type: 'createEntry', entry: { title: '跨 Profile 测试', scene: '通用', body: '同一份库' } });
    const snap = store.snapshot();
    store.dispose();
    console.log(JSON.stringify({ rev: written.rev, entries: snap.entries.length, readonly: snap.readonly }));
  `);
  assert.equal(a.rev, 1);
  assert.equal(a.entries, 1);
  assert.equal(a.readonly, false);
  const before = fs.readFileSync(file, 'utf8');

  // Profile B：另一个进程（等价于另一 Profile）启动，只能读到既有库，不得重建或覆盖。
  const b = runProfile(home, `
    const store = new LibraryStore();
    store.open();
    const snap = store.snapshot();
    store.dispose();
    console.log(JSON.stringify({ rev: snap.rev, entries: snap.entries.length, title: snap.entries[0]?.title ?? null, readonly: snap.readonly }));
  `);
  assert.equal(b.rev, 1, '第二个 Profile 应继承既有 rev，而不是从 0 重建');
  assert.equal(b.entries, 1);
  assert.equal(b.title, '跨 Profile 测试');
  assert.equal(b.readonly, false);

  const after = fs.readFileSync(file, 'utf8');
  assert.equal(after, before, '仅仅打开不应改写库文件');

  fs.rmSync(home, { recursive: true, force: true });
});
