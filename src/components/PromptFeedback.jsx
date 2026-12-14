import React, { useEffect, useState } from 'react';
import { Star, ChevronDown } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { scoreOf, scopeOf, topics } from '../../shared/prompt-feedback.mjs';
import { toast } from '@/components/ui/use-toast';

const pending = new Map();
const labels = ['未评分', '需重做', '偏差较大', '可用，需改', '接近预期', '很满意'];

function persist(id, patch) {
  const write = (pending.get(id) || Promise.resolve()).catch(() => {})
    .then(() => base44.entities.Prompt.update(id, patch));
  pending.set(id, write);
  const done = () => { if (pending.get(id) === write) pending.delete(id); };
  write.then(done, done);
  return write;
}

export default function PromptFeedback({ record }) {
  if (!record?.id) return <p className="mt-2 text-xs text-muted-foreground">这条结果未存入历史，暂时无法评分。</p>;
  return <FeedbackRow key={record.id} record={record} />;
}

function FeedbackRow({ record }) {
  const [saved, setSaved] = useState(record);
  const [hover, setHover] = useState(0);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(record.feedback_note || '');
  const [busy, setBusy] = useState(0);
  const [failed, setFailed] = useState(null);
  const score = scoreOf(saved);
  const selected = saved.feedback_topics || [];
  const id = record.id;
  useEffect(() => {
    setSaved(old => (record.feedback_at || '') > (old.feedback_at || '') ? record : old);
  }, [record]);
  useEffect(() => {
    function sync(event) {
      const row = event.detail;
      if (row.id !== id) return;
      setSaved(row);
      setNote(old => old === (saved.feedback_note || '') ? row.feedback_note || '' : old);
    }
    window.addEventListener('cine:feedback', sync);
    return () => window.removeEventListener('cine:feedback', sync);
  }, [id, saved.feedback_note]);
  async function save(change) {
    const patch = { ...change, feedback_at: new Date().toISOString(),
      feedback_scope: record.feedback_scope || scopeOf(record.context || {direction:record.direction}) };
    setBusy(n => n+1);
    try {
      const row = await persist(id, patch);
      window.dispatchEvent(new CustomEvent('cine:feedback', {detail:row}));
      setFailed(null);
    } catch {
      setFailed(change);
      toast({title:'反馈未保存，请重试', variant:'destructive'});
    } finally { setBusy(n => n-1); }
  }
  function rate(value) {
    save({rating:value, rated_at:value ? new Date().toISOString() : null});
  }
  return (
    <div onClick={event => event.stopPropagation()} className="mt-3 border-t border-border/50 pt-2 text-xs">
      <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
        <div className="flex items-center" role="group" aria-label="提示词评分" onMouseLeave={() => setHover(0)}>
          {[1,2,3,4,5].map(n => (
            <button type="button" key={n} aria-label={n + ' 星'} aria-pressed={score === n}
              title={n + ' 星 · ' + labels[n]} onMouseEnter={() => setHover(n)}
              className="p-1 rounded focus-visible:ring-2 focus-visible:ring-amber-400" onClick={() => rate(n)}>
              <Star className={'w-4 h-4 ' + (n <= (hover || score) ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/50')} />
            </button>
          ))}
        </div>
        <span aria-live="polite" className="text-[11px] text-muted-foreground">
          {busy ? '保存中…' : failed ? '未保存' : labels[hover || score || 0]}
        </span>
        {failed && <button type="button" className="text-destructive" onClick={() => save(failed)}>重试</button>}
        <button type="button" className="ml-auto flex items-center gap-1 text-muted-foreground hover:text-foreground py-1"
          aria-expanded={open} onClick={() => setOpen(!open)}>
          {selected.length || saved.feedback_note ? '查看补充' : '补充'}<ChevronDown className={'w-3 h-3 ' + (open ? 'rotate-180' : '')} />
        </button>
      </div>
      {open && <div className="mt-2 space-y-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="关注点，可多选">
          {topics.map(k => <button type="button" key={k} aria-pressed={selected.includes(k)}
            disabled={busy > 0} className={'rounded-full px-2.5 py-1 text-[11px] ' + (selected.includes(k) ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:text-foreground')}
            onClick={() => save({feedback_topics:selected.includes(k) ? selected.filter(v => v !== k) : [...selected,k]})}>{k}</button>)}
        </div>
        <textarea value={note} rows={2} maxLength={600} aria-label="补充说明" placeholder="哪儿好，哪儿还想改？（选填）"
          className="w-full rounded-lg bg-muted/40 border border-border/70 p-2 resize-y text-xs"
          onChange={e => setNote(e.target.value)}
          onBlur={() => { if (note !== (saved.feedback_note || '')) save({feedback_note:note}); }} />
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{failed ? '请重试' : busy ? '保存中…' : note !== (saved.feedback_note || '') ? '离开输入框自动保存' : saved.feedback_at ? '已保存到本机' : '可多选，也可以只打星'}</span>
          {score && <button type="button" className="hover:text-foreground" onClick={() => rate(null)}>清除评分</button>}
        </div>
      </div>}
    </div>
  );
}
