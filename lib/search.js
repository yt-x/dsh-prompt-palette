/**
 * 本地模糊搜索：不联网、不调用模型。
 *
 * 权重按字段分层（标题 > 变体名 > 场景 > 正文），token 全部命中才算匹配，
 * 支持子串与子序列两种命中方式，便于“prmt”这类跳字输入。
 */

const WEIGHT = { title: 10, variant: 6, scene: 4, body: 1 };

function lower(value) {
  return String(value ?? '').toLowerCase();
}

function subsequence(needle, haystack) {
  if (needle === '') return true;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i += 1;
  }
  return i === needle.length;
}

/** 返回 0（不中）到 2（前缀命中）的强度。 */
function strength(token, value) {
  const hay = lower(value);
  if (hay === '') return 0;
  const index = hay.indexOf(token);
  if (index === 0) return 2;
  if (index > 0) return 1.5;
  return subsequence(token, hay) ? 1 : 0;
}

function currentText(variant) {
  const version = variant.versions?.find((item) => item.id === variant.currentVersionId) ?? variant.versions?.[variant.versions.length - 1];
  return version?.text ?? '';
}

function snippetOf(token, bodies) {
  for (const body of bodies) {
    const index = lower(body).indexOf(token);
    if (index >= 0) {
      const start = Math.max(0, index - 12);
      const end = Math.min(body.length, index + token.length + 18);
      return `${start > 0 ? '…' : ''}${body.slice(start, end).replace(/\s+/g, ' ')}${end < body.length ? '…' : ''}`;
    }
  }
  return '';
}

export function scoreEntry(entry, tokens) {
  const titles = [entry.title, ...(entry.variants ?? []).map((variant) => variant.name)];
  const bodies = (entry.variants ?? []).map(currentText);
  let total = 0;
  for (const token of tokens) {
    const titleHit = Math.max(0, ...titles.map((value) => strength(token, value)));
    const sceneHit = strength(token, entry.scene);
    const bodyHit = Math.max(0, ...bodies.map((value) => strength(token, value)));
    if (titleHit === 0 && sceneHit === 0 && bodyHit === 0) return 0;
    total += WEIGHT.title * titleHit + WEIGHT.scene * sceneHit + WEIGHT.body * bodyHit;
  }
  return total + (entry.favorite ? 3 : 0);
}

function recency(entry) {
  const stamp = entry.usage?.lastUsedAt;
  const time = stamp ? Date.parse(stamp) : 0;
  return Number.isFinite(time) ? time : 0;
}

/**
 * @returns {Array<{entryId: string, score: number, snippet: string}>} 按相关度排序
 */
export function searchEntries(entries, query, options = {}) {
  const pool = (entries ?? []).filter((entry) => options.includeArchived === true || !entry.archivedAt);
  const text = lower(query).trim();
  const tokens = text === '' ? [] : text.split(/\s+/).filter(Boolean);

  const rows = pool.map((entry) => {
    const bodies = (entry.variants ?? []).map(currentText);
    if (tokens.length === 0) {
      return { entry, score: 0, snippet: '' };
    }
    const score = scoreEntry(entry, tokens);
    if (score === 0) return null;
    return { entry, score, snippet: tokens.map((token) => snippetOf(token, bodies)).find(Boolean) ?? '' };
  }).filter(Boolean);

  rows.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (Boolean(right.entry.favorite) !== Boolean(left.entry.favorite)) return right.entry.favorite ? 1 : -1;
    const delta = recency(right.entry) - recency(left.entry);
    if (delta !== 0) return delta;
    return String(left.entry.title).localeCompare(String(right.entry.title), 'zh-Hans-CN');
  });

  return rows.map((row) => ({ entryId: row.entry.id, score: row.score, snippet: row.snippet }));
}
