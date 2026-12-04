import { Matrix, Vector3 } from '@babylonjs/core';
import {
  DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS, getDungeonMovementDirectionVector,
} from '@/core/dungeon-movement/dungeonMovement.direction';
import type { DungeonPlayerMovementAttemptResolution } from '@/core/dungeon-player-movement';
import { mapDungeonDisplayPosition } from '@/core/dungeon-view/dungeonOverheadView';
import type { SpatialBody } from '@/core/dungeon-spatial/dungeonSpatialState';
import { SPATIAL_CONTACT_DIRECTION_LABELS } from '@/core/entity/components/spatial-interaction.component';
import { resolvePublicResourceUrl } from '@/core/resources/appAssetUrl';
import { resolveDungeonMapTileWorldLayout } from '@/core/scene/dungeonMapSceneLayout';
import { createLabField, createLabStatus, createLabSwitch, type LabModule } from '@/labs/kit';
import { DUNGEON_GRID_MEMORY } from '../dungeon-grid/dungeonGrid.memory';
import { DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, type DungeonOverheadViewService } from '../dungeon-overhead-view/dungeonOverheadView.references';
import { DUNGEON_TRAVERSAL_STATE_MEMORY } from '../dungeon-traversal/dungeonTraversal.memory';
import { PLAYER_MOVEMENT_BLOCKED_ATTEMPT_SERVICE_KEY, type DungeonPlayerBlockedAttemptService } from '../player-movement/playerMovement.blockedAttempt';

type Point = { x: number; y: number };
type ContactKind = NonNullable<DungeonPlayerMovementAttemptResolution['contactResponse']>['kind'];
type ContactBody = SpatialBody & { onPlayerPush: ContactKind };
const colors = { push: '#fcd34d', swap: '#c4b5fd', guide: '#6ee7b7' };
const labels = { push: '推动', swap: '换位', guide: '导向' };
const symbols = { push: '推', swap: '⇄', guide: '导' };
const iconKinds = ['push', 'swap'] as const;
const failureText: Readonly<Record<string, string>> = {
  'guide-unconfigured': '此输入方向未配置',
  'guide-conflict': '接触到的实体给出了不同导向',
  'map-boundary': '到达地图边界',
  'direction-not-supported': '当前移动模式不支持此方向',
  'movement-obstacle': '目标格步受阻',
  'blocked': '目标格步受阻',
  'not-pushable': '目标不可推动',
  'target-not-movable': '目标不可移动',
  'corner-blocked': '斜角受阻',
  'occupied': '目标格被占据',
  'terrain': '地形不可通行',
  'movement-in-progress': '相关实体正在移动',
  'reservation-conflict': '目标路径已被预约',
  'priority-conflict': '移动优先级不足',
};

function drawArrow(ctx: CanvasRenderingContext2D, from: Point, to: Point, color: string,
  dashed = false, offset = 0) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < 2) return;
  const dx = (to.x - from.x) / length, dy = (to.y - from.y) / length;
  const x = to.x - dy * offset, y = to.y + dx * offset;
  const head = Math.min(length * .4, 8);
  ctx.setLineDash(dashed ? [5, 4] : []);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(from.x - dy * offset, from.y + dx * offset);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x - head * dx + head * .55 * dy, y - head * dy - head * .55 * dx);
  ctx.lineTo(x, y);
  ctx.lineTo(x - head * dx - head * .55 * dy, y - head * dy + head * .55 * dx);
  ctx.stroke();
}

export const dungeonContactResponseDebugLabModule: LabModule = {
  id: 'dungeon-contact-response-debug',
  dependencies: ['player-movement', 'dungeon-traversal', 'dungeon-overhead-view'],
  setup(context) {
    const grid = context.memory.acquire(DUNGEON_GRID_MEMORY);
    const traversal = context.memory.acquire(DUNGEON_TRAVERSAL_STATE_MEMORY);
    const view = context.services.get<DungeonOverheadViewService>(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY);
    const attempts = context.services.get<DungeonPlayerBlockedAttemptService>(PLAYER_MOVEMENT_BLOCKED_ATTEMPT_SERVICE_KEY);
    const panel = context.ui.addPanel('dungeon-contact-response-debug', '接触响应 Debug');
    const toggle = createLabSwitch('显示接触响应', false);
    toggle.input.dataset.contactResponseDebugToggle = '';
    const selection = document.createElement('select');
    selection.dataset.contactResponseEntity = '';
    const selectionRow = createLabField('查看实体', selection);
    const detail = createLabStatus('');
    detail.dataset.contactResponseDetails = '';
    detail.style.whiteSpace = 'pre-line';
    const status = createLabStatus('等待接触响应。');
    status.dataset.contactResponseAttempt = '';
    const legend = document.createElement('small');
    const icons = { push: new Image(16, 16), swap: new Image(16, 16) };
    for (const kind of iconKinds) {
      const icon = icons[kind];
      icon.alt = '';
      icon.hidden = true;
      icon.style.verticalAlign = 'middle';
      icon.addEventListener('load', () => { icon.hidden = false; }, { once: true });
      legend.append(icon, ' ', labels[kind], '　');
    }
    legend.append('导 · 导向。虚线是输入，实线是采用的格步，× 是被拒绝的落点。');
    panel.content.append(toggle.row, selectionRow, detail, legend, status);
    selectionRow.hidden = detail.hidden = legend.hidden = status.hidden = true;

    let stopDrawing: (() => void) | undefined;
    const enable = () => {
      for (const kind of iconKinds) {
        const icon = icons[kind];
        if (!icon.hasAttribute('src')) icon.src = resolvePublicResourceUrl(`dungeon-map/contact-response/${kind}.svg`);
      }
      let source = traversal.current;
      let entries: ContactBody[] = [];
      let recent: { loadId: number; attempt: DungeonPlayerMovementAttemptResolution; expires: number } | undefined;
      const resetStatus = () => {
        status.textContent = '等待接触响应。';
        delete status.dataset.outcome;
      };
      const refreshSelection = () => {
        const selected = entries.find(body => body.entityId === selection.value);
        if (selected?.onPlayerPush !== 'guide') {
          detail.textContent = selected ? labels[selected.onPlayerPush] : '';
          return;
        }
        detail.textContent = DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.map(direction => {
          const output = selected.guideDirections?.[direction];
          return SPATIAL_CONTACT_DIRECTION_LABELS[direction] + ' → ' + (output ? SPATIAL_CONTACT_DIRECTION_LABELS[output] : '阻挡');
        }).join('\n');
      };
      const refreshEntries = () => {
        source = traversal.current;
        entries = [...(source?.bodies?.values() ?? [])].filter((body): body is ContactBody => body.onPlayerPush !== 'block');
        selection.replaceChildren(new Option(entries.length ? '选择一个实体' : '当前地图没有接触响应实体', ''),
          ...entries.map(body => new Option(labels[body.onPlayerPush] + ' · ' + body.entityId, body.entityId)));
        selection.disabled = !entries.length;
        refreshSelection();
      };
      refreshEntries();
      selection.addEventListener('change', refreshSelection);

      const offAttempt = attempts.observe(attempt => {
        const loadId = grid.current?.loadId;
        const response = attempt.contactResponse;
        if (!loadId || !response) return;
        recent = { loadId, attempt, expires: performance.now() + 1800 };
        const input = SPATIAL_CONTACT_DIRECTION_LABELS[response.requestedDirection];
        const next = response.kind === 'guide' && response.candidateDirection
          ? ' → ' + SPATIAL_CONTACT_DIRECTION_LABELS[response.candidateDirection] : '';
        const reason = response.reason ? ' · ' + (failureText[response.reason] ?? response.reason) : '';
        const blocker = response.blockingEntityIds?.length ? ' · ' + response.blockingEntityIds.join('、') : '';
        status.textContent = labels[response.kind] + ' · ' + response.entityIds.join('、') + ' · ' + input + next + reason + blocker;
        status.dataset.outcome = attempt.outcome;
      });

      const scene = context.scene;
      const layer = context.viewport.openCanvasLayer({ id: 'dungeon:contact-response-debug', title: '接触响应',
        mode: 'overlay', inputMode: 'passthrough', interactive: false, chrome: false, closable: false,
        onRender: ({ canvas, context2d: ctx }) => {
          if (source !== traversal.current) refreshEntries();
          const loaded = grid.current;
          if (recent && (recent.loadId !== loaded?.loadId || recent.expires <= performance.now())) {
            recent = undefined;
            resetStatus();
          }
          const rect = canvas.getBoundingClientRect();
          const camera = scene.activeCamera, engine = scene.getEngine();
          const surface = engine.getRenderingCanvas()?.getBoundingClientRect();
          const width = engine.getRenderWidth(), height = engine.getRenderHeight();
          if (!loaded || loaded.loadId !== source?.loadId || !camera || !surface || !width || !height || (!entries.length && !recent)) return;
          const viewport = camera.viewport.toGlobal(width, height);
          const display = view.displayedView;
          const transform = scene.getTransformMatrix();
          const project = (tileX: number, tileY: number, lift = 0): Point | undefined => {
            const tile = resolveDungeonMapTileWorldLayout(loaded, loaded.width, loaded.height, tileX, tileY);
            const [x, y, z] = mapDungeonDisplayPosition(display, [tile.center[0], tile.center[1] + tile.size[1] / 2 + lift, tile.center[2]]);
            const p = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, transform, viewport);
            if (p.z < 0 || p.z > 1 || !Number.isFinite(p.x + p.y)) return undefined;
            return { x: surface.left - rect.left + p.x * surface.width / width, y: surface.top - rect.top + p.y * surface.height / height };
          };

          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lift = .25 * Math.min(...loaded.tileSpacing);
          for (const body of entries) {
            const kind = body.onPlayerPush;
            const edge = body.boundaries?.[0];
            const x = edge ? (edge.ax + edge.bx) / 2 : body.pose.x;
            const y = edge ? (edge.ay + edge.by) / 2 : body.pose.y;
            const point = project(x, y, lift);
            if (!point) continue;
            ctx.globalAlpha = body.enabled && body.blocksMovement ? 1 : .38;
            const selected = body.entityId === selection.value;
            const icon = kind === 'guide' ? undefined : icons[kind];
            const badgeSize = icon ? 28 : 20;
            ctx.beginPath();
            ctx.roundRect(point.x - badgeSize / 2, point.y - badgeSize / 2, badgeSize, badgeSize, icon ? 5 : 0);
            ctx.fillStyle = icon ? '#121c25' : '#101923';
            ctx.fill();
            ctx.strokeStyle = icon && !selected ? colors[kind] + '80' : colors[kind];
            ctx.lineWidth = selected ? 2 : 1;
            ctx.stroke();
            if (icon?.naturalWidth) ctx.drawImage(icon, point.x - 10, point.y - 10, 20, 20);
            else {
              ctx.fillStyle = colors[kind];
              ctx.fillText(symbols[kind], point.x, point.y + 1);
            }
            if (kind === 'guide') {
              const outputs = new Set(Object.values(body.guideDirections ?? {}).filter(direction => direction !== undefined));
              for (const direction of selected ? outputs : [...outputs].slice(0, 1)) {
                const offset = getDungeonMovementDirectionVector(direction);
                const tip = project(x + offset.x * .64, y + offset.y * .64, lift);
                if (tip) drawArrow(ctx, point, tip, colors.guide);
              }
            }
          }
          ctx.globalAlpha = 1;

          const attempt = recent?.attempt, response = attempt?.contactResponse;
          if (!attempt || !response) return;
          const from = project(attempt.from.tileX, attempt.from.tileY);
          // At a wrap seam draw the local step in the input direction.
          const input = getDungeonMovementDirectionVector(response.requestedDirection);
          const requested = project(attempt.from.tileX + input.x, attempt.from.tileY + input.y);
          if (!from || !requested) return;
          drawArrow(ctx, from, requested, '#e2e8f0', true, 4);
          const vector = response.candidateDirection && getDungeonMovementDirectionVector(response.candidateDirection);
          const candidate = response.candidateTo && vector ? response.kind === 'guide'
            ? project(attempt.from.tileX + vector.x, attempt.from.tileY + vector.y)
            : response.kind === 'push' ? project(attempt.from.tileX + 2 * vector.x, attempt.from.tileY + 2 * vector.y) : from
            : undefined;
          if (response.reason) {
            const target = candidate ?? requested;
            ctx.fillStyle = '#fda4af';
            ctx.fillText('×', target.x, target.y);
          } else if (response.kind === 'guide') {
            if (candidate) drawArrow(ctx, from, candidate, colors.guide);
          } else {
            drawArrow(ctx, from, requested, colors[response.kind]);
            if (candidate) drawArrow(ctx, requested, candidate, colors[response.kind], false, 4);
          }
        },
      });
      layer.canvas.dataset.contactResponseOverlay = '';
      layer.canvas.setAttribute('aria-hidden', 'true');
      layer.show();
      const observer = scene.onAfterRenderObservable.add(() => layer.requestRender());
      return () => {
        scene.onAfterRenderObservable.remove(observer);
        offAttempt();
        selection.removeEventListener('change', refreshSelection);
        resetStatus();
        layer.dispose();
      };
    };

    toggle.input.addEventListener('change', () => {
      const enabled = toggle.input.checked;
      selectionRow.hidden = detail.hidden = legend.hidden = status.hidden = !enabled;
      if (enabled) stopDrawing = enable();
      else { stopDrawing?.(); stopDrawing = undefined; }
    });
    return () => { stopDrawing?.(); panel.root.remove(); };
  },
};
