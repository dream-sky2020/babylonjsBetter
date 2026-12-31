import type { SpatialBody } from '../dungeon-spatial/dungeonSpatialState.ts';
import type { PushStrategy } from '../entity/components/spatial-body.component.ts';
import type { DungeonSpatialWorld } from '../dungeon-spatial/dungeonSpatialWorld.ts';
import { peekBucket } from '../dungeon-spatial/sparseBuckets.ts';
import type { DungeonActionEngine } from './dungeonActionEngine.ts';
import type { DungeonMovementDirection } from '../dungeon-movement/dungeonMovement.direction.ts';
import { DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS, getDungeonMovementDirectionVector } from '../dungeon-movement/dungeonMovement.direction.ts';
import { indexSpatialBody, bodySupport, sweepSpatialPair, type SpatialPoint } from '../dungeon-spatial/dungeonSpatialGeometry.ts';

export type SpatialActionGroup = {
  id: string; kind: 'push' | 'swap'; elapsed: number; duration: number; committed: boolean;
  members: { actorId: string; from: number; to: number; path: SpatialPoint[];
    sideOffset?: SpatialPoint; recoveryOffset?: SpatialPoint;
    swapArcLengths?: number[]; swapStartDelay?: number; swapTravelDuration?: number }[];
  cells: number[]; status: 'running' | 'completed' | 'cancelled';
  recovering?: boolean; blockedBy?: string[];
  contacted?: boolean;
  /** Group timing follows the initiator's ordinary one-tile duration. */
  secondsPerTile?: number;
  segmentEndProgress?: number[];
  /** Derived lookup for constant world-space speed along the presented swap curve. */
  includeSwapPresentationDistance?: boolean;
};
export type GroupResult = { accepted: boolean; actionId?: string; durationSeconds?: number; reason?: string; blockingEntityIds: string[] };
export type PushOptions = { pushStrategy?: PushStrategy; playerContact?: boolean };

/** Ordered top first. A direct push command need not be a player contact response. */
export function resolvePushTargets(world: DungeonSpatialWorld, actorId: string, tile: number, options: PushOptions = {}) {
  const blockers = world.getStackAt(tile).reverse()
    .filter(id => world.shouldActorsBlock(actorId, id)).map(id => world.body(id)!);
  const strategy = options.pushStrategy ?? world.body(actorId)?.pushStrategy ?? 'top-only';
  const eligible = blockers.filter(b => b.pushable && b.mobility === 'movable'
    && (!options.playerContact || b.onPlayerPush === 'push'));
  const targets = strategy === 'all' ? eligible : eligible.slice(0, 1);
  return { blockers, targets, stay: targets.length < blockers.length, strategy };
}

function pushMembers(engine: DungeonActionEngine, actor: SpatialBody, targets: SpatialBody[], dest: number,
  vector: SpatialPoint, stay: boolean): SpatialActionGroup['members'] {
  const state = engine.traversal.spatial;
  const reverse = { x: -vector.x, y: -vector.y };
  const gap = stay ? 0 : Math.max(0, Math.min(...targets.map(body =>
    1 - bodySupport(state, actor, vector, body) - bodySupport(state, body, reverse, actor))));
  const offset = (p: SpatialPoint, distance: number) =>
    ({ x: p.x + vector.x * distance, y: p.y + vector.y * distance });
  const a = { ...actor.pose };
  const end = stay ? a : offset(a, 1);
  return [
    { actorId: actor.id, from: actor.tileIndex, to: stay ? actor.tileIndex : targets[0].tileIndex,
      path: [a, offset(a, gap), end, end] },
    ...targets.map(body => {
      const b = { ...body.pose };
      return { actorId: body.id, from: body.tileIndex, to: dest,
        path: [b, b, offset(b, 1 - gap), offset(b, 1)] };
    }),
  ];
}

export type SwapOptions = { basePriority?: number; progressWeight?: number; sidestep?: boolean };
export const DEFAULT_SWAP_DURATION_SECONDS = 0;
const worldDistance = (engine: DungeonActionEngine, a: SpatialPoint, b: SpatialPoint): number => {
  const from=engine.worldPositionFor?.(a.x,a.y)??[a.x,0,a.y];
  const to=engine.worldPositionFor?.(b.x,b.y)??[b.x,0,b.y];
  return Math.hypot(...to.map((value,i)=>value-from[i]));
};
export function configureSwapTiming(engine: DungeonActionEngine, group: SpatialActionGroup): void {
  const actor=group.members[0],width=engine.traversal.map.width;
  const step=worldDistance(engine,{x:actor.from%width,y:Math.floor(actor.from/width)},
    {x:actor.to%width,y:Math.floor(actor.to/width)});
  const speed=step/group.secondsPerTile!;
  group.members.forEach(member=>{member.swapArcLengths=undefined;member.swapStartDelay=undefined;member.swapTravelDuration=undefined;});
  if(group.recovering) {
    const distances=actor.path.slice(1).map((_,i)=>Math.max(...group.members.map(member=>
      worldDistance(engine,member.path[i],member.path[i+1]))));
    const total=distances.reduce((sum,value)=>sum+value,0);
    const offset=group.includeSwapPresentationDistance?Math.max(...group.members.map(member=>{
      const start=member.path[0],side=member.recoveryOffset;
      return side?worldDistance(engine,start,{x:start.x+side.x,y:start.y+side.y}):0;
    })):0;
    group.duration=Math.max(group.duration,(total+offset)/speed);
    let covered=0;
    group.segmentEndProgress=distances.map(distance=>total?(covered+=distance)/total:1);
    return;
  }
  const sampleCount=1024;
  const lengths=group.members.map(member=>{
    const start=member.path[0],end=member.path[1],side=member.sideOffset??{x:0,y:0};
    if(!group.includeSwapPresentationDistance)return worldDistance(engine,start,end);
    const a=engine.worldPositionFor?.(start.x,start.y)??[start.x,0,start.y];
    const b=engine.worldPositionFor?.(end.x,end.y)??[end.x,0,end.y];
    const c=engine.worldPositionFor?.(start.x+side.x,start.y+side.y)??[start.x+side.x,0,start.y+side.y];
    const forward=b.map((value,i)=>value-a[i]),lateral=c.map((value,i)=>value-a[i]);
    const velocity=(t:number)=>Math.hypot(...forward.map((value,i)=>value+Math.PI*Math.cos(Math.PI*t)*lateral[i]));
    const arcLengths=[0];
    for(let i=1;i<=sampleCount;i++) {
      const left=(i-1)/sampleCount,right=i/sampleCount,mid=(left+right)/2;
      arcLengths.push(arcLengths[i-1]+(velocity(left)+4*velocity(mid)+velocity(right))/(6*sampleCount));
    }
    member.swapArcLengths=arcLengths;
    return arcLengths[sampleCount];
  });
  group.duration=Math.max(group.duration,...lengths.map(length=>length/speed));
  const longest=Math.max(...lengths);
  group.members.forEach((member,i)=>{
    member.swapTravelDuration=longest>0?group.duration*lengths[i]/longest:0;
    member.swapStartDelay=group.duration-member.swapTravelDuration;
  });
}
export function configurePushTiming(group: SpatialActionGroup): void {
  const distances=group.members[0].path.slice(1).map((_,i)=>Math.max(...group.members.map(m=>
    Math.hypot(m.path[i+1].x-m.path[i].x,m.path[i+1].y-m.path[i].y))));
  const total=distances.reduce((sum,value)=>sum+value,0);
  group.duration=Math.max(.001,total*group.secondsPerTile!);
  let covered=0;
  group.segmentEndProgress=distances.map(distance=>total?(covered+=distance)/total:1);
}
export function spatialGroupProgress(group: SpatialActionGroup,t:number,n:number,member=group.members[0]):number {
  if(group.kind==='swap'&&!group.recovering) {
    const local=member.swapTravelDuration!<=0 ? 1 : Math.max(0,Math.min(1,
      (t*group.duration-(member.swapStartDelay??0))/member.swapTravelDuration!));
    if(!member.swapArcLengths)return local*n;
    const lengths=member.swapArcLengths,total=lengths[lengths.length-1],target=local*total;
    if(local>=1)return n;
    let low=0,high=lengths.length-1;
    while(low+1<high){const mid=(low+high)>>1;if(lengths[mid]<target)low=mid;else high=mid;}
    const section=lengths[high]-lengths[low];
    return n*(low+(section?(target-lengths[low])/section:0))/(lengths.length-1);
  }
  if(group.segmentEndProgress) {
    if(t>=1)return n;
    let previous=0;
    for(let i=0;i<n;i++) {
      const end=group.segmentEndProgress[i];
      if(t<end||i===n-1)return i+(end>previous?Math.max(0,Math.min(1,(t-previous)/(end-previous))):1);
      previous=end;
    }
  }
  return t*n;
}
export function requestSpatialGroup(engine: DungeonActionEngine, kind: 'push'|'swap', actorId: string,
  target: string|DungeonMovementDirection, duration=kind==='swap'?DEFAULT_SWAP_DURATION_SECONDS:.6,
  secondsPerTile=kind==='swap'?.6:duration, includeSwapPresentationDistance=true,
  options?: SwapOptions & PushOptions): GroupResult {
  const world=engine.traversal, actor=world.body(actorId), reject=(reason:string,ids:string[]=[]):GroupResult=>({accepted:false,reason,blockingEntityIds:ids});
  if(!Number.isFinite(duration)||duration<0||kind==='push'&&duration===0)throw new RangeError('协同动作时长必须为非负有限数。');
  if(!Number.isFinite(secondsPerTile)||secondsPerTile<=0)throw new RangeError('发起者每格耗时必须为正有限数。');
  if(kind==='swap'&&(!Number.isFinite(engine.swapPresentationOffset)||engine.swapPresentationOffset<0))throw new RangeError('换位错身幅度必须为非负有限数。');
  if(!actor?.enabled||actor.mobility!=='movable')return reject('actor-not-movable');
  let pushed: SpatialBody[] = [];
  let stay = false;
  let other, direction: DungeonMovementDirection;
  if(kind==='push') {
    direction=target as DungeonMovementDirection;if(direction.includes('-'))return reject('cardinal-push-only');
    const step=world.inspectStep(actorId,actor.tileIndex,direction,{ignoreDynamicOccupancy:true,checkStaticObstacles:false});
    if(step.toTileIndex===undefined)return reject('map-boundary');
    const selection = resolvePushTargets(world, actorId, step.toTileIndex, options);
    pushed = selection.targets;
    stay = selection.stay;
    if (!pushed.length || (stay && selection.strategy === 'all')) {
      return reject('not-pushable', selection.blockers.filter(b => !pushed.includes(b)).map(b => b.id));
    }
    other = pushed[0];
    if (pushed.some(b => engine.isBusy(b.id))) return reject('movement-in-progress');
    const approach = world.inspectStep(actorId, actor.tileIndex, direction,
      { ignoreBodyIds: selection.blockers.map(body => body.id) });
    if (approach.blockedReason) return reject('blocked', [...approach.blockingEntityIds]);
  } else {
    other=world.body(target);if(!other?.enabled||other.mobility!=='movable')return reject('target-not-movable');
    const dx=other.logicalPosition.tileX-actor.logicalPosition.tileX,dy=other.logicalPosition.tileY-actor.logicalPosition.tileY;
    if(Math.max(Math.abs(dx),Math.abs(dy))!==1)return reject('swap-needs-neighbours');
    direction=DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.find(dir=>{
      const vector=getDungeonMovementDirectionVector(dir);return vector.x===dx&&vector.y===dy;
    })!;
  }
  const groupIds=new Set([actor.id,other.id,...pushed.map(b => b.id)]);
  const initiatorAction=engine.actionStateOf(actor.id),targetAction=engine.actionStateOf(other.id);
  if(initiatorAction.kind!=='idle'||kind==='push'&&targetAction.kind!=='idle'
    ||kind==='swap'&&targetAction.kind!=='idle'&&targetAction.kind!=='move')return reject('movement-in-progress');
  const oldTargetMove=targetAction.kind==='move'?targetAction.request:undefined;
  if(oldTargetMove) {
    const basePriority=options?.basePriority??0,progressWeight=options?.progressWeight??engine.config.progressWeight;
    if(!Number.isFinite(basePriority)||!Number.isFinite(progressWeight)||progressWeight<0)throw new RangeError('换位优先级必须为有效数值。');
    const difference=basePriority-engine.priorityOf(oldTargetMove);
    if(difference<0||difference===0&&actor.id.localeCompare(other.id)>=0)return reject('priority-conflict',[other.id]);
  }
  const vector=getDungeonMovementDirectionVector(direction),from=actor.tileIndex;
  if(kind==='swap') {
    const reverse=DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.find(dir=>{
      const opposite=getDungeonMovementDirectionVector(dir);return opposite.x===-vector.x&&opposite.y===-vector.y;
    })!;
    for(const [body,dir] of [[actor,direction],[other,reverse]] as const) {
      const step=world.inspectStep(body.id,body.tileIndex,dir,{ignoreBodyIds:[...groupIds],ignoreDirectionMode:body===other});
      if(step.blockedReason)return reject(step.blockedReason,[...step.blockingEntityIds]);
    }
  }
  let dest = from;
  for (const body of pushed) {
    const step = world.inspectStep(body.id, body.tileIndex, direction, { ignoreBodyIds: [...groupIds] });
    if (step.toTileIndex === undefined || step.blockedReason) return reject('blocked', [...step.blockingEntityIds]);
    dest = step.toTileIndex;
  }
  const cells = new Set([from, other.tileIndex, dest]);
  const members: SpatialActionGroup['members'] = kind === 'push'
    ? pushMembers(engine, actor, pushed, dest, vector, stay)
    : [actor, other].map((body, index) => {
      const peer = index ? actor : other;
      return { actorId: body.id, from: body.tileIndex, to: peer.tileIndex, path: [
        { ...body.pose }, { x: peer.logicalPosition.tileX, y: peer.logicalPosition.tileY },
      ] };
    });
  // Swap participants cross deliberately. Push participants must share a legal trajectory.
  if (kind === 'push') for (const [index, m] of members.entries()) {
    for (const peer of members.slice(index + 1)) {
      if (m.to === peer.to && world.shouldActorsBlock(m.actorId, peer.actorId)) return reject('participants-overlap');
      for (let i = 1; i < m.path.length; i++) {
        if (sweepSpatialPair(world.spatial, world.body(m.actorId)!, m.path[i-1], m.path[i],
          world.body(peer.actorId)!, peer.path[i-1], peer.path[i])) return reject('participants-overlap');
      }
    }
  }
  for(const m of members) for(let i=1;i<m.path.length;i++) {
    const p=m.path[i],prev=m.path[i-1];
    if(p.x<-.25||p.y<-.25||p.x>world.map.width-.75||p.y>world.map.height-.75)return reject('no-space-for-trajectory');
    const hits=engine.sweepBlockingIds(world.body(m.actorId)!,prev,p,groupIds);if(hits.length)return reject('trajectory-blocked',hits);
    for(let x=Math.floor(Math.min(p.x,prev.x)+.25);x<=Math.floor(Math.max(p.x,prev.x)+.75);x++)
      for(let y=Math.floor(Math.min(p.y,prev.y)+.25);y<=Math.floor(Math.max(p.y,prev.y)+.75);y++)
        if(x>=0&&x<world.map.width&&y>=0&&y<world.map.height)cells.add(y*world.map.width+x);
  }
  if(kind==='swap' && options?.sidestep !== false) {
    // Cosmetic sidestep never decides whether a logical swap is legal. Reduce it
    // near third-party geometry/edges, down to a straight crossing when necessary.
    for(const amplitude of [engine.swapPresentationOffset,engine.swapPresentationOffset/2,0]) {
      const length=Math.hypot(vector.x,vector.y);
      const offsets=members.map((_,i)=>({x:-vector.y/length*amplitude*(i?-1:1),y:vector.x/length*amplitude*(i?-1:1)}));
      const clear=members.every((m,i)=>{
        let previous=m.path[0];
        for(let sample=1;sample<=16;sample++) {
          const t=sample/16,s=t,arc=sample===16?0:Math.sin(Math.PI*t);
          const point={x:m.path[0].x+(m.path[1].x-m.path[0].x)*s+offsets[i].x*arc,
            y:m.path[0].y+(m.path[1].y-m.path[0].y)*s+offsets[i].y*arc};
          if(point.x<-.25||point.y<-.25||point.x>world.map.width-.75||point.y>world.map.height-.75
            ||engine.sweepBlockingIds(world.body(m.actorId)!,previous,point,groupIds).length)return false;
          previous=point;
        }
        return true;
      });
      if(clear){members.forEach((m,i)=>{m.sideOffset=offsets[i];});break;}
    }
  }
  for (const member of members) {
    for (const cell of [member.from, member.to]) {
      const reservations = peekBucket(engine.movementReservationsByTile, cell);
      if (reservations) for (const owner of reservations.keys()) {
        if (owner !== oldTargetMove?.actorId && world.shouldActorsBlock(member.actorId, owner)) return reject('reservation-conflict');
      }
      for (const g of engine.storage.groups!.values()) {
        if (g.status === 'running' && g.members.some(m => (m.from === cell || m.to === cell)
          && world.shouldActorsBlock(member.actorId, m.actorId))) return reject('reservation-conflict');
      }
    }
  }
  const id=`${kind}:${engine.storage.nextRequestSequence++}`;
  const group:SpatialActionGroup={id,kind,elapsed:0,duration,committed:false,members,cells:[...cells],status:'running'};
  if(kind==='push'){group.secondsPerTile=duration;configurePushTiming(group);}
  if(kind==='swap'){group.secondsPerTile=secondsPerTile;group.includeSwapPresentationDistance=includeSwapPresentationDistance;configureSwapTiming(engine,group);}
  engine.storage.groups!.set(id,group);
  if(oldTargetMove)engine.supersedeMoveForSwap(oldTargetMove,id);
  return {accepted:true,actionId:id,durationSeconds:group.duration,blockingEntityIds:[]};
}
export function advanceSpatialGroups(engine:DungeonActionEngine,delta:number,ready:()=>boolean=()=>true) {
  groups: for(const group of engine.storage.groups!.values()) {
    if (!ready()) return;
    if(group.status!=='running')continue;
    const nextElapsed=Math.min(group.duration,group.elapsed+delta),t=nextElapsed/group.duration;
    const poses = group.members.map(m => {
      const n=m.path.length-1,scaled=spatialGroupProgress(group,t,n,m);
      const i=Math.min(n-1,Math.floor(scaled)),u=Math.min(1,scaled-i),a=m.path[i],b=m.path[i+1];
      return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};
    });
    const ignore=new Set(group.members.map(m=>m.actorId));
    for(let i=0;i<group.members.length;i++) {
      const body=engine.traversal.body(group.members[i].actorId)!;
      const hits=engine.sweepBlockingIds(body,body.pose,poses[i],ignore,group.recovering);
      if(hits.length) {group.blockedBy=hits;if(!group.recovering)engine.cancelGroup(group.id);continue groups;}
    }
    group.elapsed=nextElapsed;
    for(const m of group.members) {
      const body=engine.traversal.body(m.actorId)!;
      body.pose=poses[group.members.indexOf(m)];indexSpatialBody(engine.traversal.spatial,body);
      const offset=group.recovering?m.recoveryOffset:m.sideOffset;
      const swapParameter=group.kind==='swap'&&!group.recovering?spatialGroupProgress(group,t,1,m):t;
      const weight=t>=1?0:group.recovering?1-t:Math.sin(Math.PI*swapParameter);
      body.presentationOffset=offset&&weight?{x:offset.x*weight,y:offset.y*weight}:undefined;
      engine.projectBody(body);
    }
    if(group.kind==='push'&&!group.recovering&&!group.contacted&&t>=(group.segmentEndProgress?.[0]??0)){group.contacted=true;engine.groupChanged(group,'contact');}
    if (t >= (group.kind === 'swap' ? 1 : .5) && !group.committed && !group.recovering) {
      engine.traversal.commitGroup(group.members);
      group.committed = true;
      engine.groupChanged(group, 'committed');
    }
    if(t>=1){group.status=group.recovering?'cancelled':'completed';engine.groupChanged(group,group.recovering?'cancelled':'completed');}
  }
}
