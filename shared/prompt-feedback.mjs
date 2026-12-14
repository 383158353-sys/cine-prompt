// Only these prewritten checks can leave the local feedback store.
const checks = {
  '图号对应': [/图\s*[一二三四五六七八九\d]|参考图|顺序|图号|编号/, '按实际附件顺序核对每张图的编号与用途，区分待改图和参考图。'],
  '空间机位': [/方向|空间|左侧|右侧|机位|反打|透视|位置|朝向|座次|构图/, '区分机位、画面左右和物体自身朝向。换机位时复核位置及遮挡。'],
  '人物一致': [/人脸|身份|发型|服装|五官|长相|造型|人物|年龄/, '核对人物身份、外貌和造型，只改变本次指定属性。'],
  '修改范围': [/只改|别动|其他不变|其它不变|不要改|保持|局部|不变|保留/, '区分本次允许修改、必须保留和可以自由设计的部分，避免扩大修改范围。'],
  '光影质感': [/材质|光线|光影|质感|颜色|色温|阴影|色调|风格/, '用可见的光源方向、明暗关系和材质表现描述质感，服从当前参考。'],
  '动作连续': [/动作|走位|衔接|台词|口型|节奏|运镜|时长/, '核对起止动作、持物、视线和时长。保留明确指定的台词。'],
  '表达清晰': [/精简|啰嗦|漏掉|漏写|太长|说清|不完整/, '合并重复描述，保留明确要求和必要的执行细节。']
};
export const topics = [...Object.keys(checks), '其他'];
export function scoreOf(row) {
  const n = row?.rating;
  return Number.isInteger(n) && n >= 1 && n <= 5 && (n !== 3 || row?.rated_at) ? n : null;
}
export function scopeOf(input) {
  switch (input.mode) {
    case 'sheet': case 'multi_view': case 'viewpoint': return 'viewpoint:' + input.subject;
    case 'video': case 'video_director': case 'video_batch': return 'video';
    case 'reverse': return 'reverse:' + (input.extract || input.dimension);
    case 'repair': return input.hd_upscale ? 'upscale' : 'repair';
    case 'style_swap': return 'style_swap';
    default: return 'enhance:' + input.direction;
  }
}
function classify(text) {
  return Object.keys(checks).filter(key => checks[key][0].test(text));
}
export function revisionOf(previous, draft) {
  if (!previous?.id || previous.scope !== draft.scope) return {};
  const sameBase = draft.images.length && draft.images[0] === previous.images[0];
  if (!sameBase && !(previous.restored && !draft.images.length && !previous.images.length)) return {};
  const a = previous.text, b = draft.text;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a[a.length-1-j] === b[b.length-1-j]) j++;
  const delta = b.slice(i, b.length-j);
  const changedRefs = previous.images.length !== draft.images.length || draft.images.some((img,k) => img !== previous.images[k]);
  const hints = classify(delta);
  if (changedRefs && !hints.includes('图号对应')) hints.push('图号对应');
  return {
    parent_prompt_id: previous.id, revision_root: previous.root || previous.id,
    revision_kind: previous.restored ? 'continued' : 'same_reference',
    revision_topics: hints, instructions_changed: a !== b, references_changed: changedRefs
  };
}

// Group retries under one root. A revision is a clue, never a rating.
export function feedbackSummary(rows) {
  const ratings = [0,0,0,0,0], explicit = new Map(), edits = new Map(), recovered = new Map();
  const byId = new Map(rows.map(row => [row.id, row]));
  function add(map,key,root) {
    if (!Object.hasOwn(checks,key)) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(root);
  }
  for (const row of rows) {
    const n = scoreOf(row);
    if (n) ratings[n-1]++;
    const root = row.revision_root || row.id;
    if (!root) continue;
    const selected = Array.isArray(row.feedback_topics) ? row.feedback_topics : [];
    for (const key of selected) add(explicit,key,root);
    for (const key of classify(String(row.feedback_note || ''))) add(explicit,key,root);
    if (row.parent_prompt_id && Array.isArray(row.revision_topics)) {
      const before = scoreOf(byId.get(row.parent_prompt_id));
      for (const key of row.revision_topics) {
        add(edits,key,root);
        if (before && before <= 2 && n >= 4) add(recovered,key,root);
      }
    }
  }
  const counts = map => Object.fromEntries([...map].map(([key, set]) => [key,set.size]));
  return {ratings, explicit:counts(explicit), edits:counts(edits), recovered:counts(recovered)};
}
export function feedbackInstruction(rows, request) {
  const scope = scopeOf(request);
  const {explicit, edits, recovered} = feedbackSummary(rows.filter(row => row.feedback_scope === scope));
  const focus = Object.keys(checks)
    .filter(k => (explicit[k] || 0) >= 1 || recovered[k] || (edits[k] || 0) >= 3)
    .filter(k => k !== '图号对应' || request.file_urls?.length > 1)
    .sort((a,b) => (recovered[b]||0) - (recovered[a]||0) || (explicit[b]||0) - (explicit[a]||0) || (edits[b]||0) - (edits[a]||0))
    .slice(0,2);
  return focus.length ? '\n\n内部复核，仅在适用时执行，以本次明确要求为准，不输出检查过程。\n' +
    focus.map(k => checks[k][1]).join('\n') : '';
}
