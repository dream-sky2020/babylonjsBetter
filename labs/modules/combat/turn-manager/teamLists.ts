import { canDrop, moveTeam, type TeamList } from './teamMove.ts';
import { editTeamList, type TurnData } from './turnManager.memory.ts';
import type { TeamIdentity } from '../../shared/party-data/partyData.memory.ts';

const lists = [
  ['turnOrder', '队伍行动顺序'],
  ['actedTeams', '已行动队伍'],
  ['pendingTeams', '未行动队伍'],
] as const;

export function createTeamLists(parent: HTMLElement, commit: (turn: TurnData) => void) {
  const controls = lists.map(([key, label]) => {
    const group = document.createElement('section');
    group.className = 'turn-team-list';
    group.dataset.list = key;
    const header = document.createElement('div');
    const title = document.createElement('strong');
    const add = document.createElement('select');
    add.setAttribute('aria-label', label + ' 添加');
    header.append(title, add);
    const rows = document.createElement('div');
    rows.className = 'turn-team-rows';
    group.append(header, rows);
    parent.append(group);
    return { key, label, group, title, add, rows };
  });

  let cancelDrag: (() => void) | undefined;
  function drag(e: PointerEvent, handle: HTMLButtonElement, from: TeamList, index: number, turn: TurnData) {
    if (e.button !== 0 || !e.isPrimary || cancelDrag) return;
    e.stopPropagation();
    handle.setPointerCapture(e.pointerId);
    const row = handle.parentElement!;
    const scroll = parent.closest<HTMLElement>('.lab-panels');
    const events = new AbortController();
    const options = { signal: events.signal };
    let ghost: HTMLElement | undefined;
    let marker: Element | undefined;
    let target: { key: TeamList; gap: number } | undefined;
    let frame = 0;
    let x = e.clientX, y = e.clientY;

    function locate() {
      marker?.removeAttribute('data-insert');
      marker = undefined;
      target = undefined;
      const hit = document.elementFromPoint(x, y);
      const list = controls.find(c => c.group.contains(hit));
      if (!list || !canDrop(from, list.key)) return;
      const rows = Array.from(list.rows.children);
      const gap = rows.filter(el => {
        const r = el.getBoundingClientRect();
        return y >= r.top + r.height / 2;
      }).length;
      marker = rows[gap] ?? rows.at(-1) ?? list.rows;
      marker.setAttribute('data-insert', gap === rows.length ? 'after' : 'before');
      target = { key: list.key, gap };
    }

    function autoScroll() {
      if (!scroll) return;
      const rect = scroll.getBoundingClientRect();
      const speed = y < rect.top + 95 ? -7 : y > rect.bottom - 36 ? 7 : 0;
      if (speed && x >= rect.left && x <= rect.right) {
        scroll.scrollTop += speed;
        locate();
      }
      frame = requestAnimationFrame(autoScroll);
    }

    function cancel() {
      events.abort();
      cancelAnimationFrame(frame);
      ghost?.remove();
      row.classList.remove('is-moving');
      marker?.removeAttribute('data-insert');
      if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      cancelDrag = undefined;
    }
    cancelDrag = cancel;
    handle.addEventListener('pointermove', event => {
      if (event.pointerId !== e.pointerId) return;
      x = event.clientX;
      y = event.clientY;
      if (!ghost) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 4) return;
        ghost = document.createElement('div');
        ghost.className = 'turn-team-ghost';
        ghost.textContent = handle.getAttribute('aria-label');
        document.body.append(ghost);
        row.classList.add('is-moving');
        autoScroll();
      }
      ghost.style.transform = 'translate(' + (x + 10) + 'px,' + (y + 10) + 'px)';
      locate();
    }, options);
    handle.addEventListener('pointerup', event => {
      if (event.pointerId !== e.pointerId) return;
      if (ghost) { x = event.clientX; y = event.clientY; locate(); }
      cancel();
      if (!target) return;
      const result = moveTeam(turn, from, index, target.key, target.gap);
      if (result !== turn) commit(result);
    }, options);
    handle.addEventListener('lostpointercapture', cancel, options);
    handle.addEventListener('pointercancel', cancel, options);
    window.addEventListener('blur', cancel, options);
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape') cancel();
    }, options);
  }

  function render(turn: TurnData, teams: TeamIdentity[]) {
    cancelDrag?.();
    for (const { key, label, title, add, rows } of controls) {
      const ids = turn[key];
      title.textContent = label + ' · ' + ids.length;
      add.replaceChildren(new Option('＋ 添加队伍', ''));
      for (const team of teams) {
        if (!ids.includes(team.id)) add.add(new Option(team.名称 + ' · ' + team.id, team.id));
      }
      add.hidden = add.options.length === 1;
      add.onchange = () => {
        if (add.value) commit(editTeamList(turn, key, [...ids, add.value]));
      };
      rows.replaceChildren();
      ids.forEach((id, index) => {
        const team = teams.find(t => t.id === id);
        const name = team?.名称 ?? '未找到队伍';
        const row = document.createElement('div');
        row.className = 'turn-team-row';
        row.dataset.team = id;
        row.classList.toggle('is-current', key === 'turnOrder' && turn.currentTeam === id);
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'turn-team-handle';
        handle.setAttribute('aria-label', name + ' · ' + id);
        handle.title = name + ' · ' + id + '｜拖动或按 ↑ ↓ 排序' + (key === 'turnOrder' ? '' : '，← → 切换行动状态');
        const number = document.createElement('b');
        number.textContent = String(index + 1);
        const text = document.createElement('span');
        text.textContent = name;
        const code = document.createElement('small');
        code.textContent = id;
        handle.append(number, text, code);
        handle.onpointerdown = e => drag(e, handle, key, index, turn);
        handle.onkeydown = e => {
          let to: TeamList = key;
          let gap: number;
          if (e.key === 'ArrowUp') gap = index - 1;
          else if (e.key === 'ArrowDown') gap = index + 2;
          else if (key !== 'turnOrder' && ['ArrowLeft','ArrowRight'].includes(e.key)) {
            to = key === 'actedTeams' ? 'pendingTeams' : 'actedTeams';
            gap = turn[to].length;
          } else return;
          e.preventDefault();
          e.stopPropagation();
          const next = moveTeam(turn, key, index, to, gap);
          if (next === turn) return;
          commit(next);
          const dest = controls.find(c => c.key === to)!;
          dest.rows.children[next[to].indexOf(id)]?.querySelector('button')?.focus();
        };
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.className = 'turn-team-remove';
        remove.setAttribute('aria-label', '从' + label + '移除' + name);
        remove.onclick = () => commit(editTeamList(turn, key, ids.filter((_, i) => i !== index)));
        row.append(handle, remove);
        rows.append(row);
      });
    }
  }
  return { render, dispose: () => cancelDrag?.() };
}
