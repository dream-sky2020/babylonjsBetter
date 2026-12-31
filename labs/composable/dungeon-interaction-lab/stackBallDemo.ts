import type { LabModule } from '@/labs/kit';
import { DUNGEON_AGENT_CONTROL_SERVICE_KEY } from '@/core/dungeon-agent/dungeonAgentControl';
import { createDefaultDungeonAgentControllerRegistry } from '@/core/dungeon-agent/dungeonAgent.controllers';
import { DUNGEON_AGENT_STATE_MEMORY } from '@/labs/modules/dungeon/dungeon-agent/dungeonAgent.memory';
import { dungeonRuntimeCommitRequest } from '@/labs/modules/dungeon/dungeon-map-loader/dungeonMapLoader.protocol';

const ids = ['stack-ball-west', 'stack-ball-east'];
export const stackBallDemo: LabModule = {
  id: 'stack-ball-demo',
  dependencies: ['dungeon-agent'],
  setup(context) {
    const panel = context.ui.addPanel('stack-ball-demo', '堆叠球测试');
    const memory = context.memory.acquire(DUNGEON_AGENT_STATE_MEMORY);
    const control = context.services.get(DUNGEON_AGENT_CONTROL_SERVICE_KEY);
    const controllers = createDefaultDungeonAgentControllerRegistry();
    const stationary = controllers.get('stationary')!;
    const live = document.createElement('p');
    const stop = context.scheduler.register({
      id: 'stack-ball-status', phase: 'debug', order: 220, intervalSeconds: 0.1,
      description: '显示测试球位置、优先级和堆叠顺序',
      run() {
        if (panel.content.hidden) return;
        const data = memory.current;
        const commands = data?.presetKey === 'dungeon_interaction_test' && control.acquire(data.loadId);
        const red = data?.agents.get(ids[0]!);
        const blue = data?.agents.get(ids[1]!);
        if (!commands || !red || !blue) {
          live.textContent = '请切换到 NPC 与地块交互测试场。';
          return;
        }
        const world = commands.state.traversal;
        const position = (index: number) => `(${index % world.map.width},${Math.floor(index / world.map.width)})`;
        const order = red.tileIndex === blue.tileIndex
          ? world.getStackAt(red.tileIndex).filter(id => ids.includes(id)) : [];
        const layer = order.length === 2 ? ` · ${order[1] === red.entityId ? '红球' : '蓝球'}在上` : '';
        const text = `红球 ${position(red.tileIndex)} 优先级 ${red.effectiveStackPriority} · 蓝球 ${position(blue.tileIndex)} 优先级 ${blue.effectiveStackPriority}${layer}`;
        if (live.textContent !== text) live.textContent = text;
      },
    });
    const status = document.createElement('p');
    const hint = document.createElement('p');
    hint.textContent = '两球在 (5,14) 和 (9,14) 之间往返，在 (7,14) 重叠 3 秒。在 Agent 面板调优先级。固定两球后，从 (7,13) 向南推，玩家移动面板可选 A 只推上层或 B 整组推动。';
    const stack = document.createElement('button');
    const patrol = document.createElement('button');
    stack.type = patrol.type = 'button';
    stack.textContent = '重新堆叠并停留';
    patrol.textContent = '重置并恢复相向巡逻';
    panel.content.append(hint, live, stack, patrol, status);

    function run(restack: boolean) {
      const data = memory.current;
      const commands = data?.presetKey === 'dungeon_interaction_test' && control.acquire(data.loadId);
      if (!commands) return '请先回到 NPC 与地块交互测试场。';
      const { traversal, movementResolver, agents } = commands.state;
      const balls = agents.filter(a => ids.includes(a.binding.entity.id));
      if (balls.length !== 2 || balls.some(a => !a.enabled)) return '测试球未就绪。';
      if (balls.some(a => a.movement || movementResolver.isBusy(a.binding.entity.id))) return '球正在移动，请稍后再试。';
      const center = traversal.map.topology.tileIndexById.get('tile:7,14');
      if (center === undefined) return '找不到棋盘中心格。';
      if (restack && traversal.shouldActorsBlock(ids[0]!, ids[1]!)) return '两球碰撞层相互阻挡，无法堆叠。';
      const placements = balls.map(ball => ({ ball, tile: restack ? center : ball.binding.initialTileIndex }));
      // Validate both landings before changing either controller or pose.
      for (const { tile } of placements) {
        if (traversal.getStackAt(tile).some(id => !ids.includes(id))
          || movementResolver.movementReservationsByTile[tile]?.size) {
          return restack ? '请先让出 (7,14)。' : '请先让出两侧起点 (5,14) 和 (9,14)。';
        }
      }
      for (const { ball, tile } of placements) {
        const id = ball.binding.entity.id;
        if (restack) commands.setController(id, stationary);
        else commands.resetController(id);
        commands.teleport(id, tile);
        ball.facing = ball.binding.gridAgent.initialFacing;
      }
      memory.markChanged();
      void context.communication.request(dungeonRuntimeCommitRequest, { reason: 'actor-position-teleported' });
      if (restack) return '已在 (7,14) 重叠停留，保留当前优先级。';
      return commands.settings.controllersEnabled ? '两球已在两侧同步重新出发。' : '已回到起点，请在 Agent 面板开启 Controller。';
    }
    stack.onclick = () => { status.textContent = run(true); };
    patrol.onclick = () => { status.textContent = run(false); };
    return () => { stop(); panel.root.remove(); };
  },
};
