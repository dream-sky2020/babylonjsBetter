import { inspectNodeCss, nodeCssLimit } from '@/core/ui-document/uiNodeCss';

// The renderer puts the original appearance in inline declarations. Custom CSS
// lives in scoped stylesheets, so computed styles would mix the two sources.
export function legacyNodeCss(visual: Element) {
  const blocks: string[] = [];
  let partial = false;
  const roots = Array.from(visual.children).filter(el => !el.matches('style,script,[data-ui-node]'));
  function visit(el: Element, selector: string) {
    if (el.matches('style,script,[data-ui-node],[data-ui-visual]')) return;
    const lines: string[] = [];
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      // Read values through CSSOM to keep shorthand declarations intact.
      const names = new Set(Array.from(el.style.cssText.matchAll(/(?:^|;)\s*([-\w]+):/g), m => m[1]));
      for (const name of names) {
        const value = el.style.getPropertyValue(name);
        if (!value || /[;{}]|\/\*/.test(value)) { partial = true; continue; }
        const line = name + ': ' + value + ';';
        // Validate against root properties even for parts to exclude geometry.
        const check = inspectNodeCss(line);
        if (check.count === 1 && !check.issues.length) lines.push(line);
        else if (/^(background|border|font|color|text|filter|mask)/.test(name)) partial = true;
      }
    }
    if (lines.length) {
      const block = selector === '&' ? lines.join('\n') : selector + ' {\n  ' + lines.join('\n  ') + '\n}';
      if (inspectNodeCss(block).issues.length) partial = true;
      else blocks.push(block);
    }
    const children = Array.from(el.children);
    const parts = new Map<string, number>();
    for (const child of children) {
      const key = child.getAttribute('data-ui-part') || '';
      parts.set(key, (parts.get(key) ?? 0) + 1);
    }
    children.forEach((child, index) => {
      const part = child.getAttribute('data-ui-part');
      const segment = part && /^[\w-]+$/.test(part) && parts.get(part) === 1
        ? '[data-ui-part="' + part + '"]' : child.localName + ':nth-child(' + (index+1) + ')';
      visit(child, selector + ' > ' + segment);
    });
  }
  for (const root of roots) {
    visit(root, roots.length === 1 ? '&' : '&:nth-child(' + (Array.from(visual.children).indexOf(root)+1) + ')');
  }
  const css = blocks.join('\n\n');
  if (css.length > nodeCssLimit) throw Error('样式超过 ' + nodeCssLimit + ' 字符，未复制');
  if (!css) throw Error('当前节点没有可转换的传统样式');
  return {css, partial};
}
