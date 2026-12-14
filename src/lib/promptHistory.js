import { useRef, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { revisionOf, scopeOf } from '../../shared/prompt-feedback.mjs';

export function usePromptHistory() {
  const last = useRef(null);
  return async (record, images, restored) => {
    const context = record.context;
    const draft = {
      scope: scopeOf(context),
      images: images.filter(img => !img.paletteScope).map(img => img.backup || img.file || img.url || img.preview),
      text: String(record.raw_input || '')
    };
    const origin = restored?._origin;
    const prev = last.current?.origin === origin?.id && last.current
      ? last.current : origin;
    const saved = await base44.entities.Prompt.create({
      ...record, rating: null, feedback_scope: draft.scope, ...revisionOf(prev, draft)
    });
    last.current = { ...draft, id: saved.id, root: saved.revision_root, origin: origin?.id };
    return {...saved, _source: last.current, _images:images};
  };
}

export function restoreHistory(row) {
  const ctx = row.context;
  return { ...ctx, _origin: {
    id: row.id, scope: scopeOf(ctx), images: ctx.file_urls || [], restored: true,
    text: row.raw_input || '', root: row.revision_root
  }};
}

// A fork carries only draft inputs. The PS reply channel stays on its original tab.
export function copyDraft(images, result, context) {
  const copies = images.map(image => ({
    ...image, bridgeOriginal: false, file: image.file || image.backup,
    preview: image.file || image.backup ? URL.createObjectURL(image.file || image.backup) : image.preview
  }));
  const origin = result?._history?._source;
  return { images: copies, context: { ...context, _images: copies,
    _origin: origin ? {...origin, restored:true} : undefined } };
}

export function useTaskRun(active, context, kind, run) {
  const visible = useRef(active);
  visible.current = active;
  useEffect(() => {
    // Consumed before execution, including under React Strict Mode or a remount.
    if (context?._run === kind) {
      delete context._run;
      run();
    }
  }, [context, kind, run]);
  return visible;
}
