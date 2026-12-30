export type SourceLayoutState = { width: number; hidden: boolean };

const icons = {
  side: 'M2 3h16v14H2z M8 3v14',
  refresh: 'M17 8a7 7 0 1 0-.8 6 M17 3v5h-5',
  find: 'M14 8.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0 M13 13l5 5',
  copy: 'M7 7h10v11H7z M13 4V2H3v11h1',
  more: 'M4 10h.2 M10 10h.2 M16 10h.2',
  maximize: 'M3 3h14v14H3z',
  restore: 'M3 7h10v10H3z M7 4V3h10v10h-1',
  close: 'M5 5l10 10 M15 5L5 15',
};

function icon(button: HTMLButtonElement, name: keyof typeof icons, title: string) {
  button.title = title;
  button.setAttribute('aria-label', title);
  button.innerHTML = `<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none"
    stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.5}" stroke-linejoin="round" stroke-linecap="round">
    <path d="${icons[name]}"/></svg>`;
}

export function mountSourceLayout(dialog: HTMLDialogElement, save: () => void) {
  const select = dialog.querySelector('select')!;
  const strip = dialog.querySelector('nav')!;
  const splitter = dialog.querySelector<HTMLElement>('.source-divider')!;
  const toolbar = dialog.querySelector<HTMLElement>('.source-toolbar')!;
  const toggle = dialog.querySelector<HTMLButtonElement>('.source-toggle')!;
  const menu = dialog.querySelector<HTMLElement>('.source-more')!;
  function tool(name: keyof typeof icons, title: string) {
    const button = document.createElement('button');
    button.type = 'button';
    icon(button, name, title);
    toolbar.append(button);
    return button;
  }
  const refresh = tool('refresh', '重新读取');
  const find = tool('find', '查找');
  const copy = tool('copy', '复制全文');
  const more = tool('more', '更多操作');
  const maximize = tool('maximize', '最大化');
  const close = tool('close', '关闭');
  more.setAttribute('aria-expanded', 'false');
  function showMenu(open: boolean) {
    menu.hidden = !open;
    more.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button')?.focus();
  }
  more.onclick = () => showMenu(!!menu.hidden);
  menu.onclick = () => showMenu(false);
  dialog.addEventListener('pointerdown', event => {
    if (!menu.hidden && !more.contains(event.target as Node) && !menu.contains(event.target as Node)) showMenu(false);
  });
  dialog.addEventListener('keydown', event => {
    if (!menu.hidden && event.key === 'Escape') {
      event.preventDefault();
      showMenu(false);
      more.focus();
    }
  });
  const revealTab = () => strip.querySelector('[aria-current]')?.parentElement
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  maximize.onclick = () => {
    const expanded = dialog.classList.toggle('expanded');
    icon(maximize, expanded ? 'restore' : 'maximize', expanded ? '还原' : '最大化');
    revealTab();
    save();
  };
  strip.ondblclick = event => {
    if (!(event.target as Element).closest('button:last-child')) maximize.click();
  };
  strip.onwheel = event => {
    if (event.deltaX || event.ctrlKey || strip.scrollWidth <= strip.clientWidth) return;
    event.preventDefault();
    strip.scrollLeft += event.deltaY;
  };

  const state = { width: 255, hidden: false };
  function layout() {
    const max = Math.max(150, Math.min(560, dialog.clientWidth - 330));
    const min = Math.min(185, max);
    const width = Math.max(min, Math.min(state.width, max));
    dialog.style.setProperty('--source-side', width + 'px');
    dialog.classList.toggle('source-compact', state.hidden);
    icon(toggle, 'side', state.hidden ? '展开源码目录' : '收起源码目录');
    toggle.setAttribute('aria-expanded', String(!state.hidden));
    splitter.setAttribute('aria-valuemin', String(min));
    splitter.setAttribute('aria-valuemax', String(max));
    splitter.setAttribute('aria-valuenow', String(width));
  }
  function resize(width: number) {
    state.width = width;
    layout();
    state.width = Number(splitter.getAttribute('aria-valuenow'));
    save();
  }
  toggle.onclick = () => {
    state.hidden = !state.hidden;
    layout();
    revealTab();
    save();
  };
  splitter.onpointerdown = event => {
    if (event.button !== 0) return;
    splitter.setPointerCapture(event.pointerId);
    splitter.classList.add('dragging');
  };
  splitter.onpointermove = event => {
    if (splitter.hasPointerCapture(event.pointerId)) resize(Math.round(event.clientX - dialog.getBoundingClientRect().left));
  };
  splitter.onlostpointercapture = () => { splitter.classList.remove('dragging'); revealTab(); };
  splitter.ondblclick = () => resize(255);
  splitter.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    resize(Number(splitter.getAttribute('aria-valuenow')) + (event.key === 'ArrowRight' ? 12 : -12));
  };
  const observer = new ResizeObserver(() => { layout(); revealTab(); });
  observer.observe(dialog);
  dialog.addEventListener('close', () => observer.disconnect(), { once: true });
  layout();
  return {
    select, strip, close, refresh, find, copy, maximize, state, toggle,
    restore(saved?: SourceLayoutState) {
      if (!saved || !Number.isFinite(saved.width)) return;
      state.width = saved.width;
      state.hidden = !!saved.hidden;
      layout();
    },
  };
}
