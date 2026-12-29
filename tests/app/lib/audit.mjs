// What a person sees and can press on the page now, measured in the page itself. Used as p.evaluate(`(${audit})()`).
// It gives what is wrong, in words: too little contrast, a control that is too small, or something cut off.
export function audit() {
  const wrong = [];
  const say = (element, what) => wrong.push(`${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}": ${what}`);
  const numbers = (color) => color.match(/[\d.]+/g).map(Number);
  const light = (color) => {
    const [r, g, b] = numbers(color).slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (one, two) => { const [a, b] = [light(one), light(two)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
  /** The colour behind an element. Every background of the app is either solid or absent. */
  const behind = (element) => {
    for (let e = element; e; e = e.parentElement) {
      const color = getComputedStyle(e).backgroundColor;
      const [, , , alpha = 1] = numbers(color);
      if (alpha === 1) return color;
      if (alpha !== 0) throw new Error(`a background that is half clear: ${color}`);
    }
    return 'rgb(255, 255, 255)';
  };
  const dialog = document.querySelector('dialog[open]');
  const root = dialog ?? document.body;
  const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible';
  const all = [...root.querySelectorAll('*')].filter(seen);
  let texts = 0;
  for (const e of all) {
    const style = getComputedStyle(e);
    const off = e.closest('[aria-disabled=true]');
    if (!off && [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) {
      texts += 1;
      for (let up = e; up; up = up.parentElement) if (getComputedStyle(up).opacity !== '1') say(e, 'is half clear');
      const size = parseFloat(style.fontSize);
      const need = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      const has = contrast(style.color, behind(e));
      if (has < need) say(e, `text contrast ${has.toFixed(2)}, needs ${need}`);
    }
    const box = e.getBoundingClientRect();
    if (box.left < -0.5 || box.right > document.documentElement.clientWidth + 0.5) say(e, `is cut off at the side: ${Math.round(box.left)} to ${Math.round(box.right)}`);
    // A long name scrolls inside its field, as in any text field. Its reason and label may not.
    if (e.scrollWidth > e.clientWidth + 1 && !e.matches('input#name') && style.display !== 'inline') say(e, 'holds more than its width');
    if (!e.matches('a, button, input, select')) continue;
    // A tick-box is as large as its label, which ticks it too, and the browser draws its edge.
    const tick = e.matches('[type=checkbox]');
    const { width, height } = tick ? e.closest('label').getBoundingClientRect() : box;
    if (width < 43.99 || height < 43.99) say(e, `is ${Math.round(width)} by ${Math.round(height)} pixels`);
    if (!tick && e.matches('button, input, select, .button') && !off) {
      const around = behind(e.parentElement);
      const edge = Math.max(contrast(style.borderTopColor, around), contrast(style.backgroundColor, around));
      if (edge < 3) say(e, `edge contrast ${edge.toFixed(2)}, needs 3`);
    }
  }
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) wrong.push('the page scrolls sideways');
  if (!texts) wrong.push('nothing was measured');
  return [...new Set(wrong)];
}

/** The control that has the focus: its name, whether its ring can be seen, and whether the navigation hides it. */
export function focus() {
  const e = document.activeElement;
  const { outlineStyle, outlineWidth } = getComputedStyle(e);
  const box = e.getBoundingClientRect();
  const nav = document.querySelector('nav');
  const bar = nav && getComputedStyle(nav).position === 'fixed' && !nav.contains(e) && !e.closest('dialog') ? nav.getBoundingClientRect().top : innerHeight;
  return {
    name: (e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent ?? e.textContent).trim(),
    tag: e.tagName, ring: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2,
    hidden: e !== document.body && (box.height < bar ? box.bottom > bar + 0.5 || box.top < -0.5 : false),
  };
}
