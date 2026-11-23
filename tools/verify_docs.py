#!/usr/bin/env python3
# verify_docs.py — 项目文档门禁（个人工作流 v2.1，stdlib 单文件）
# 用法: python verify_docs.py <项目根目录>
# TODO.md: T1 四区 / T2 ≤1500字 / T3 无流水词 / T4 下一步带验证方式 / T5 状态词白名单 / T6 完成项证据指针
# PLAN.md: P1 活区索引 ≤100行 / P2 禁入完成态条目（完成即归档）
# docs/ 与 decisions/: D1 禁词 / D2 禁止文件:行号 / D3 引用存在性 / D4 decisions 三段式 / D5 docs 归属登记(WARN) / D6 跨文档重复块(WARN)
# 项目登记: R1 规格工作流登记 / R2 入口可达 / R3 框架检测 / R4 当前变更入口疑似未归档(WARN) / G1 规格产物未入库(WARN)
# 门禁自检: G0 pre-commit 钩子是否在位并调用本脚本(WARN)
# 分发方式: 由 install-gate-hook.sh 复制进各项目 tools/ 并入库；多副本靠版本号对账
import re
import shutil
import subprocess
import sys
from pathlib import Path

VERSION = '2.1'

FAIL, WARN = [], []


def fail(check, msg):
    FAIL.append((check, msg))


def warn(check, msg):
    WARN.append((check, msg))


def read(p):
    return p.read_text(encoding='utf-8', errors='replace')


def section_lines(text, key):
    lines, out, on = text.splitlines(), [], False
    for ln in lines:
        if re.match(r'^#{2,3}\s+', ln):
            if on:
                break
            on = key in ln
            continue
        if on:
            out.append(ln)
    return out


PATH_RE = re.compile(
    r'(?<![A-Za-z0-9])(?:\.\.?[\\/])?'
    r'[A-Za-z0-9_\-\u4e00-\u9fff.]+[\\/]'
    r'(?:[A-Za-z0-9_\-\u4e00-\u9fff.]+[\\/])*'
    r'[A-Za-z0-9_\-\u4e00-\u9fff.]+(?:\.[A-Za-z0-9_\-]+)?'
)


def path_candidates(text):
    """Return plausible repository-relative paths mentioned in text."""
    values = []
    for match in re.finditer(r'`([^`]+)`', text):
        values.append(match.group(1).strip())
    values.extend(PATH_RE.findall(text))
    out = []
    for value in values:
        value = value.strip().rstrip('.,;:，。；：）)]}')
        if value.startswith(('http://', 'https://', '~/', '/', 'C:', 'D:', 'E:')):
            continue
        if value not in out:
            out.append(value)
    return out


def repo_path(root, value):
    """Resolve a repository-relative pointer without allowing escape."""
    value = value.replace('\\', '/')
    candidate = (root / value).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        return None
    return candidate


def check_project_registration(root):
    """Check the framework-neutral project mapping and framework facts."""
    agents = root / 'AGENTS.md'
    detected = []
    if (root / 'openspec').exists():
        detected.append(('OpenSpec', root / 'openspec'))
    if (root / '.specify').exists() or list(root.glob('.opencode/commands/speckit.*.md')):
        detected.append(('SpecKit', root / '.specify'))
    if (root / 'docs/superpowers').exists():
        detected.append(('Superpowers', root / 'docs/superpowers'))

    if not agents.exists():
        if detected or (root / 'TODO.md').exists():
            label = '、'.join(name for name, _ in detected) if detected else '项目已进入开发阶段'
            fail('R1', f'{label}，但项目 AGENTS.md 不存在')
        else:
            warn('R1', '未找到项目 AGENTS.md，项目尚未显示进入开发阶段')
        return

    text = read(agents)
    marker = re.search(r'^##\s+规格工作流登记\s*$', text, re.M)
    if not marker:
        if detected or (root / 'TODO.md').exists():
            label = '、'.join(name for name, _ in detected) if detected else '项目已进入开发阶段'
            fail('R1', f'{label}，但缺少「规格工作流登记」区块')
        else:
            warn('R1', '项目尚未显示进入开发阶段，暂不要求规格工作流登记')
        return

    block = text[marker.end():]
    next_section = re.search(r'^##\s+', block, re.M)
    if next_section:
        block = block[:next_section.start()]

    fields = {
        '当前规格入口': False,
        '当前变更入口': True,
        '历史变更入口': True,
        '验证证据入口': False,
    }
    current_change_paths, history_paths = [], []
    for field, allow_none in fields.items():
        match = re.search(rf'^-\s*{re.escape(field)}：(.+)$', block, re.M)
        if not match:
            fail('R2', f'规格工作流登记缺少字段: {field}')
            continue
        value = match.group(1).strip()
        if value in {'无', '`无`', '-', '—'}:
            if not allow_none:
                fail('R2', f'{field} 不能为无')
            continue
        candidates = path_candidates(value)
        if not candidates:
            fail('R2', f'{field} 未提供可检查的仓库路径: {value}')
            continue
        existing = []
        for value in candidates:
            candidate = repo_path(root, value)
            if candidate and candidate.exists():
                existing.append(candidate)
        if not existing:
            fail('R2', f'{field} 路径不存在: {value}')
        if field == '当前变更入口':
            current_change_paths = existing
        elif field == '历史变更入口':
            history_paths = existing

    # R4: 当前变更入口里疑似已完成未归档的变更记录（WARN，软提醒不阻断）。
    # 判据：markdown 内任务勾选全完成（有 [x] 且无 [ ]），或出现「状态：完成」。
    # 历史变更入口若为当前入口的子目录（如 OpenSpec 的 changes/archive/），排除其下文件。
    for entry in current_change_paths:
        files = [entry] if entry.is_file() else sorted(entry.rglob('*.md'))
        for f in files:
            if any(f == h or h in f.parents for h in history_paths):
                continue
            t = read(f)
            done = len(re.findall(r'-\s*\[[xX]\]', t))
            todo = len(re.findall(r'-\s*\[ \]', t))
            status_done = re.search(r'(?:当前)?状态[:：]\s*完成', t)
            if (done and not todo) or status_done:
                warn('R4', f'当前变更入口中疑似已完成未归档: {f.relative_to(root)}（收尾后请移入历史变更入口）')

    if detected:
        names = {name for name, _ in detected}
        if '### 已检测的规格工具' not in block:
            fail('R3', '检测到规格工具，但缺少「已检测的规格工具」小节')
        for name, marker_path in detected:
            if name not in block:
                fail('R3', f'检测到 {name}，但登记区块未记录该工具')
            command = {'OpenSpec': 'openspec', 'SpecKit': 'specify'}.get(name)
            if command and shutil.which(command) is None:
                warn('R3', f'检测到 {name}，但 CLI 不在 PATH: {command}')
    else:
        if '未检测到' not in block and '无框架' not in block:
            warn('R3', '未检测到框架，但登记区块没有明确写出「未检测到」')


def check_gate_hook(root):
    """G0（WARN）：门禁自检——pre-commit 钩子是否在位并调用了 verify_docs.py。
    软安装变硬事实：门禁每次被跑都顺带审计自己的不可绕过性。非 git 仓库跳过。"""
    if not (root / '.git').exists():
        return
    hook = root / '.git' / 'hooks' / 'pre-commit'
    if not hook.exists():
        warn('G0', '门禁未上钩子：.git/hooks/pre-commit 不存在'
             '（装法：bash ~/.agents/tools/install-gate-hook.sh <项目根>，幂等）')
        return
    if 'verify_docs.py' not in read(hook):
        warn('G0', 'pre-commit 钩子存在但未调用 verify_docs.py（需人工合并进现有钩子，不得覆盖）')


def check_uncommitted_artifacts(root):
    """G1（WARN）：规格/契约类产物存在未入库改动 = 中断会话留下的草稿，让门禁自己叫。
    判据：登记区块声明的「当前规格/当前变更/验证证据」三个入口 + TODO.md，
    git status --porcelain 里首列为空（未暂存改动）或为 '?'（未跟踪）即命中。
    只在项目有「规格工作流登记」区块时启用；非 git 仓库 / 无 git 时跳过。
    注意：已暂存的改动（首列 M/A）不算——pre-commit 阶段正在被本次提交入库。"""
    git = shutil.which('git')
    agents = root / 'AGENTS.md'
    if git is None or not (root / '.git').exists() or not agents.exists():
        return
    text = read(agents)
    m = re.search(r'^##\s+规格工作流登记\s*$', text, re.M)
    if not m:
        return
    block = text[m.end():]
    nxt = re.search(r'^##\s+', block, re.M)
    if nxt:
        block = block[:nxt.start()]
    watch = ['TODO.md']
    for field in ('当前规格入口', '当前变更入口', '验证证据入口'):
        mm = re.search(rf'^-\s*{re.escape(field)}：(.+)$', block, re.M)
        if mm:
            watch.extend(path_candidates(mm.group(1)))
    expanded = set()
    for w in watch:
        if not w:
            continue
        expanded.add(w)
        parent = str(Path(w).parent).replace('\\', '/')
        if '.' in Path(w).name and parent not in ('', '.'):
            expanded.add(parent)        # 入口是文件时也盯它所在目录：整目录未入库的草稿（如 specs/007-*）也抓得到
    watch = sorted(expanded)
    if not watch:
        return
    try:
        out = subprocess.run(
            [git, '-C', str(root), 'status', '--porcelain', '--'] + watch,
            capture_output=True, text=True, timeout=30, encoding='utf-8',
            errors='replace').stdout
    except Exception:
        return
    dirty = []
    for line in out.splitlines():
        if not line.strip():
            continue
        if line.startswith('??') or line[1] != ' ':   # '??' 未跟踪 / Y 列非空 = 工作区仍有未暂存改动（'MM' 也抓）
            dirty.append(line[3:].strip().strip('"'))
    if dirty:
        warn('G1', '规格产物存在未入库改动 %d 处（中断草稿？先入库再谈收尾）: %s%s'
             % (len(dirty), '; '.join(dirty[:5]), ' …' if len(dirty) > 5 else ''))


def check_todo(root):
    p = root / 'TODO.md'
    if not p.exists():
        fail('T0', 'TODO.md 不存在')
        return
    t = read(p)
    for h in ['功能进度', '当前状态', '下一步', '阻塞']:
        if not re.search(rf'^#{{2,3}}\s*.*{h}', t, re.M):
            fail('T1', f'缺少必需区块: {h}')
    n = len(re.sub(r'\s', '', t))
    if n > 1500:
        fail('T2', f'TODO 超长: {n} 字 > 1500')
    for w in ['✅', '本会话完成', '历史完成']:
        if w in t:
            fail('T3', f'出现流水词: {w}')
    for ln in section_lines(t, '下一步'):
        m = re.match(r'^\s*\d+\.\s+(.+)', ln)
        if m:
            item = m.group(1)
            if '——' not in item:
                fail('T4', f'下一步缺验证方式分隔符「——」: {item[:40]}')
            elif not item.split('——', 1)[1].strip():
                fail('T4', f'验证方式为空: {item[:40]}')
    ok = {'未开始', '进行中', '完成', '搁置'}
    for ln in section_lines(t, '功能进度'):
        m = re.match(r'^\s*\|(.+)\|\s*$', ln)
        if not m:
            continue
        cells = [c.strip() for c in m.group(1).split('|')]
        if len(cells) < 2:
            continue
        if cells[0] == '功能' or set(cells[0]) <= set('-: '):
            continue
        if cells[1] not in ok:
            fail('T5', f'状态词不在白名单: 「{cells[1]}」（行: {cells[0][:30]}）')
        if cells[1] == '完成':
            evidence = '|'.join(cells[2:]).strip() if len(cells) > 2 else ''
            if not evidence or evidence in {'-', '—', '`—`'}:
                fail('T6', f'完成项缺少证据指针: {cells[0][:30]}')
                continue
            candidates = path_candidates(evidence)
            existing = []
            for value in candidates:
                candidate = repo_path(root, value)
                if candidate and candidate.exists():
                    existing.append(candidate)
            if not candidates:
                fail('T6', f'完成项未提供可检查的证据路径: {cells[0][:30]}')
            elif not existing:
                fail('T6', f'完成项证据路径不存在: {cells[0][:30]} -> {candidates[0]}')


BANNED_FAIL = ['以前', '曾经', '已实现', '未来计划']
BANNED_WARN = ['不再']


def check_docs(root):
    for sub in ('docs', 'decisions'):
        d = root / sub
        if not d.exists():
            continue
        for f in sorted(d.rglob('*.md')):
            t = read(f)
            rel = f.relative_to(root)
            for w in BANNED_FAIL:
                if w in t:
                    fail('D1', f'{rel}: 禁词「{w}」')
            for w in BANNED_WARN:
                if w in t:
                    warn('D1', f'{rel}: 慎用历史词「{w}」')
            for m in re.finditer(r'[\w\-./\\]+\.(?:py|ts|js|md):\d+', t):
                fail('D2', f'{rel}: 禁止文件:行号引用「{m.group(0)}」，改用 文件::符号')
            for m in re.finditer(r'`([^`\s]+\.(?:py|md|toml|yaml|yml|json))`', t):
                ref = m.group(1)
                if ref.startswith(('http', '~')):
                    continue
                if '/' not in ref and '\\' not in ref:
                    continue  # 裸文件名（多为示例），只查带路径的引用
                if '*' in ref:
                    if not list(root.glob(ref)):
                        fail('D3', f'{rel}: 引用不存在「{ref}」')
                elif not (root / ref).exists():
                    fail('D3', f'{rel}: 引用不存在「{ref}」')
    d = root / 'decisions'
    if d.exists():
        for f in sorted(d.rglob('*.md')):
            t = read(f)
            for h in ['## Problem', '## Decision', '## Alternatives considered']:
                if h not in t:
                    fail('D4', f'{f.relative_to(root)}: 缺段「{h}」')


def check_plan(root):
    """P1：PLAN.md 是活区索引不是档案馆，≤100 行（digest not archive）。
    P2：活区禁入完成态条目——完成的切片必须移入历史变更入口，不打钩留存。"""
    p = root / 'PLAN.md'
    if not p.exists():
        return
    t = read(p)
    n = len(t.splitlines())
    if n > 100:
        fail('P1', f'PLAN.md {n} 行 > 100：完成项归档、活区只留在手切片索引')
    if re.search(r'-\s*\[[xX]\]', t) or re.search(r'\|\s*完成\s*\|', t):
        fail('P2', 'PLAN.md 出现完成态条目：完成的切片必须归档离开活区')


def check_docs_ownership(root):
    """D5（WARN）：docs/ 下每篇文档应在 AGENTS.md 分工表中登记归属（按文件名提及即算）。"""
    agents = root / 'AGENTS.md'
    d = root / 'docs'
    if not agents.exists() or not d.exists():
        return
    text = read(agents)
    for f in sorted(d.rglob('*.md')):
        if f.name not in text:
            warn('D5', f'{f.relative_to(root)} 未在 AGENTS.md 分工表中登记归属')


def check_duplicate_blocks(root):
    """D6（WARN）：跨文档重复块——同一内容块出现在多个文档 = 双份事实源，漂移前体。
    判据：连续 3 行以上内容行（去空白 ≥10 字符、非标题/分隔线）出现在 2 个以上文件。"""
    files = sorted(set(root.glob('*.md')) | set(root.glob('docs/**/*.md'))
                   | set(root.glob('decisions/**/*.md')))
    blocks = {}
    for f in files:
        lines = []
        for ln in read(f).splitlines():
            s = re.sub(r'\s+', ' ', ln).strip()
            if len(s) < 10 or s.startswith('#') or set(s) <= set('|-: '):
                lines.append('')
            else:
                lines.append(s)
        for i in range(len(lines) - 2):
            if lines[i] and lines[i + 1] and lines[i + 2]:
                key = (lines[i], lines[i + 1], lines[i + 2])
                blocks.setdefault(key, set()).add(str(f.relative_to(root)))
    for key, where in blocks.items():
        if len(where) > 1:
            warn('D6', '重复块出现在多个文档: %s（「%s…」）'
                 % ('、'.join(sorted(where)), key[0][:30]))


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()
    check_project_registration(root)
    check_todo(root)
    check_plan(root)
    check_docs(root)
    check_docs_ownership(root)
    check_duplicate_blocks(root)
    check_uncommitted_artifacts(root)
    check_gate_hook(root)
    print(f'verify_docs.py v{VERSION}')
    for c, m in WARN:
        print(f'[WARN] {c}: {m}')
    if FAIL:
        for c, m in FAIL:
            print(f'[FAIL] {c}: {m}')
        print(f'\n{len(FAIL)} 项未通过。')
        sys.exit(1)
    print('全部通过。')
    sys.exit(0)


if __name__ == '__main__':
    main()
