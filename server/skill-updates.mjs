import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const UPDATE_URL = 'https://raw.githubusercontent.com/383158353-sys/cine-prompt/main/server/skill-pack.json';
const LIMIT = 24000;
const INTERVAL = 6 * 60 * 60 * 1000;
const SCOPES = ['common','character','scene','reverse','repair','viewpoint','style_swap','video'];
const bundled = JSON.parse(fs.readFileSync(new URL('./skill-pack.json', import.meta.url), 'utf8'));

export function validateSkillPack(pack) {
  if (!pack || pack.schema !== 1 || !Number.isSafeInteger(pack.revision) || pack.revision < 1 ||
      typeof pack.updated !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(pack.updated) ||
      !pack.rules || Object.keys(pack.rules).length !== SCOPES.length ||
      Object.keys(pack).some(k => !['schema','revision','updated','rules'].includes(k))) return false;
  return SCOPES.every(key => typeof pack.rules[key] === 'string' && pack.rules[key].trim().length > 0 && pack.rules[key].length <= 1800);
}

export function createSkillUpdater(directory, options = {}) {
  const file = path.join(directory, 'skill-pack-cache.json');
  const fetcher = options.fetcher || globalThis.fetch;
  const now = options.now || Date.now;
  const enabled = options.enabled ?? (process.env.CINE_SKILL_AUTO_UPDATE !== '0' && !process.env.NODE_TEST_CONTEXT);
  let active = bundled, next = 0, pending;
  try {
    if (fs.statSync(file).size > LIMIT) throw Error('oversized cache');
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (validateSkillPack(stored) && stored.revision > active.revision) active = stored;
  } catch { /* use bundled rules */ }
  const refresh = () => {
    if (!enabled || now() < next || pending) return pending || Promise.resolve(active);
    next = now() + INTERVAL;
    pending = (async () => {
      try {
        const res = await fetcher(UPDATE_URL, { redirect:'error', signal:AbortSignal.timeout(4000), headers:{Accept:'application/json'} });
        if (!res.ok) throw Error('skill update unavailable');
        const reader = res.body.getReader();
        const chunks = []; let length = 0;
        try {
          while (true) {
            const {done,value} = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > LIMIT) throw Error('oversized skill pack');
            chunks.push(Buffer.from(value));
          }
        } finally { await reader.cancel().catch(() => {}); }
        const candidate = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!validateSkillPack(candidate) || candidate.revision <= active.revision) return active;
        fs.mkdirSync(directory, {recursive:true});
        const tmp = file + '.' + randomUUID() + '.tmp';
        try {
          fs.writeFileSync(tmp, JSON.stringify(candidate), {flag:'wx',mode:0o600});
          fs.renameSync(tmp,file);
        } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
        active = candidate;
      } catch { /* network/validation/write failure never breaks prompt generation */ }
      return active;
    })().finally(() => { pending = undefined; });
    return pending;
  };
  return { snapshot() { void refresh(); return active; }, refresh };
}

const updaters = new Map();
export function getSkillPack(directory) {
  if (!updaters.has(directory)) updaters.set(directory, createSkillUpdater(directory));
  return updaters.get(directory).snapshot();
}

export function appendSkillRules(prompt, pack, scope) {
  const extra = scope !== 'common' && SCOPES.includes(scope) ? pack.rules[scope] : '';
  return prompt + '\n\n【通用专业规则】\n' + [pack.rules.common, extra].filter(Boolean).join('\n') +
    '\n这些规则只补充本任务；用户当前明确要求、参考图锁定、输出字段与原始对白优先。不要输出规则本身、版本号或平台专用命令。';
}

// Translate common legacy image parameters into language; never touch video dialogue.
export function portableImagePrompt(value, lang = 'en') {
  if (typeof value !== 'string') return '';
  return value
    .replace(/(?:^|\s)--ar\s+(\d+(?:\.\d+)?:\d+(?:\.\d+)?)(?=\s|[，。,.]|$)/gi, (_, ratio) => lang === 'zh' ? '，画幅比例 ' + ratio : ', aspect ratio ' + ratio)
    .replace(/(?:^|\s)--(?:v(?:ersion)?\s*\d+(?:\.\d+)?|style\s+raw|raw|hd|fast|relax|turbo|(?:s|stylize|w|weird|c|chaos|q|quality|seed)\s+\d+(?:\.\d+)?)(?=\s|[，。,.]|$)/gi, '')
    .replace(/(?:^|\s)--no\s+/gi, lang === 'zh' ? '\n避免：' : '\nAvoid: ')
    .trim();
}
