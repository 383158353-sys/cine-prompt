// PS keeps the full input list and appends returned files in upload order.
// Each unmodified thumbnail keeps its initial PS slot, even after a deletion.
export function psPayload(payload, images, originalCount) {
  let next = originalCount;
  const slots = images.map(image => image.file ? ++next : image.psSlot);
  if (next - originalCount !== payload.images.length ||
      slots.some(slot => !Number.isInteger(slot) || slot < 1 || slot > next)) {
    throw new Error('回传图片与 PS 图号不一致，请重新从 PS 发起优化。');
  }
  if (slots.every((slot, i) => slot === i + 1)) return payload;
  const digits = '零一二三四五六七八九';
  const convert = value => typeof value !== 'string' ? value : value.replace(
    /((?:图片?|第|\b(?:image|img|picture|photo|figure)\b)\s*#?\s*)([0-9]+|[一二三四五六七八九])(?![0-9零一二三四五六七八九十百千万]|[.．]\d)(\s*张(?:图片?)?)?/gi,
    (match, prefix, number, suffix = '') => {
      if (prefix.startsWith('第') && !suffix.trim().startsWith('张图')) return match;
      const chinese = digits.includes(number);
      const index = chinese ? digits.indexOf(number) : Number(number);
      const slot = slots[index - 1];
      if (!slot || slot === index) return match;
      return prefix + (chinese ? digits[slot] : slot) + suffix;
    }
  );
  return { ...payload, prompt: convert(payload.prompt), prompt_en: convert(payload.prompt_en), prompt_zh: convert(payload.prompt_zh) };
}
