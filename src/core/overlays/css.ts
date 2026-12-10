/**
 * Custom styling is plain CSS the person writes for their own overlay. It is checked before it is saved
 * and again before it is drawn. It cannot load other styles or scripts, reach other websites for anything
 * but pictures over https, or close the style block. Elements carry classes such as .lo-goal to aim at.
 */
export const MAX_CSS = 6000;

export type CssCheck = { ok: true; css: string } | { ok: false; reason: string };

export function checkCss(input: string): CssCheck {
  const css = input.replace(/\r\n?/g, '\n');
  if (css.length > MAX_CSS) return { ok: false, reason: `Custom CSS can be at most ${MAX_CSS} characters.` };
  // Escapes are removed first so \69mport and similar tricks are caught.
  const flat = css
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, h: string) =>
      String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)),
    )
    .replace(/\\(.)/g, '$1')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const banned: [RegExp, string][] = [
    [/@import/i, 'Custom CSS cannot import other styles.'],
    [/@font-face|@charset|@namespace/i, 'Custom CSS cannot use @font-face, @charset or @namespace.'],
    [/[<>]/, 'Custom CSS cannot contain < or >.'],
    [/javascript:|vbscript:|expression\s*\(|behavior\s*:|-moz-binding/i, 'That CSS is not allowed.'],
    [/image-set\s*\(|src\s*\(/i, 'Use a plain url("https://…") for pictures.'],
  ];
  for (const [re, reason] of banned) if (re.test(flat)) return { ok: false, reason };
  for (const m of flat.matchAll(/url\(\s*([^)]*)\)/gi)) {
    const target = m[1]!.trim().replace(/^['"]|['"]$/g, '');
    if (
      !/^https:\/\//i.test(target) &&
      !/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(target)
    )
      return { ok: false, reason: 'Pictures in custom CSS must be https addresses.' };
  }
  let depth = 0;
  for (const ch of flat) {
    if (ch === '{') depth++;
    else if (ch === '}' && --depth < 0)
      return { ok: false, reason: 'There is an extra } in the custom CSS.' };
  }
  if (depth !== 0) return { ok: false, reason: 'A { in the custom CSS is never closed.' };
  return { ok: true, css };
}
