import { cellConflict, solidCell } from '../dungeon-spatial/spatialCells.ts';
import { buildPushPlan, pushProgress, samplePath, type PushPlan } from './pushPlan.ts';
import { resolveMotion, type PushKinematics } from './pushKinematics.ts';
import type { DungeonMoveRequest } from '../dungeon-movement/dungeonMovement.types.ts';
import type { SpatialBody } from '../dungeon-spatial/dungeonSpatialState.ts';
import type { PushStrategy } from '../entity/components/spatial-body.component.ts';
import type { DungeonSpatialWorld } from '../dungeon-spatial/dungeonSpatialWorld.ts';
import { peekBucket } from '../dungeon-spatial/sparseBuckets.ts';
import type { DungeonActionEngine } from './dungeonActionEngine.ts';
import type { DungeonMovementDirection } from '../dungeon-movement/dungeonMovement.direction.ts';
import { DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS, getDungeonMovementDirectionVector } from '../dungeon-movement/dungeonMovement.direction.ts';
import type { SpatialPoint } from '../dungeon-spatial/dungeonSpatialState.ts';

export type SpatialActionGroup = {
  id: string; kind: 'push' | 'swap'; elapsed: number; duration: number; committed: boolean;
  members: { actorId: string; from: number; to: number; path: SpatialPoint[];
    sideOffset?: SpatialPoint; recoveryOffset?: SpatialPoint;
    swapArcLengths?: number[]; swapStartDelay?: number; swapTravelDuration?: number }[];
  crossingPoints: number[];
  direction: DungeonMovementDirection;
  cells: number[]; status: 'running' | 'completed' | 'cancelled';
  recovering?: boolean; blockedBy?: string[];
  contacted?: boolean;
  motion?: PushKinematics;
  pushPlan?: PushPlan;
  commitProgress?: number;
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
  const stacks = [...world.cellsAt(actorId,tile).values()].filter(solidCell).map(cell =>
    world.getStackAt(cell.tile).reverse().filter(id => {
      const target = world.body(id)?.coverage?.get(cell.tile);
      return id !== actorId && target && cellConflict(cell,target);
    }).map(id => world.body(id)!));
  const blockers = [...new Set(stacks.flat())];
  const initiator = world.body(actorId);
  const eligible = blockers.filter(b => b.pushable && b.mobility === 'movable'
    && (!options.playerContact || b.onPlayerPush === 'push'));
  let strategy = initiator?.pushPolicyOverride?.pushStrategy ?? initiator?.pushStrategy ?? 'top-only';
  let priority = initiator?.pushPolicyOverride?.pushPriority ?? initiator?.pushPriority ?? 0;
  // Bottom to top: ties favor a target over the initiator, then the highest eligible target.
  for (let i = eligible.length - 1; i >= 0; i--) {
    const body = eligible[i]!;
    const response = body.pushPolicyOverride?.receivedPushStrategy ?? body.receivedPushStrategy;
    const rank = body.pushPolicyOverride?.pushPriority ?? body.pushPriority ?? 0;
    if (response && response !== 'inherit' && rank >= priority) {
      strategy = response;
      priority = rank;
    }
  }
  strategy = options.pushStrategy ?? strategy;
  const targets = strategy === 'all' ? eligible : [...new Set(stacks.flatMap(stack => stack.filter(b => eligible.includes(b)).slice(0,1)))];
  return { blockers, targets, stay: targets.length < blockers.length, strategy };
}

function pushMembers(engine: DungeonActionEngine, actor: SpatialBody, targets: SpatialBody[], destinations: Map<string,number>,
  vector: SpatialPoint, motion: PushKinematics, seconds:number) {
  const p = motion.params;
  motion.resumed = !!(p.pushKeepContact && p.pushFollow && !p.pushFollowDelay && engine.pushContacts.matches(actor,targets,motion.direction));
  const plan = buildPushPlan(p,seconds,undefined,0,motion.resumed);
  const offset = plan.offset.at(-1)!;
  if(offset) motion.offset={x:vector.x*offset,y:vector.y*offset};
  const members=[actor,...targets].map(body=>({
    actorId:body.id,from:body.tileIndex,
    to:body===actor && !p.pushFollow ? actor.tileIndex : destinations.get(body.id)!,
    path:(body===actor?plan.actor:plan.target).map(d=>({x:body.pose.x+vector.x*d,y:body.pose.y+vector.y*d})),
  }));
  return {plan,members};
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
  if(group.pushPlan&&!group.recovering)return pushProgress(group.pushPlan,t);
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
  const destinations = new Map<string,number>();
  let stay = false;
  let other, direction: DungeonMovementDirection;
  if(kind==='push') {
    direction=target as DungeonMovementDirection;if(direction.includes('-'))return reject('cardinal-push-only');
    const step=world.inspectStep(actorId,actor.tileIndex,direction,{ignoreDynamicOccupancy:true,checkStaticObstacles:false});
    if(step.toTileIndex===undefined)return reject('map-boundary');
    destinations.set(actorId,step.toTileIndex);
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
  const vector=getDungeonMovementDirectionVector(direction);
  if(kind==='swap') {
    const reverse=DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.find(dir=>{
      const opposite=getDungeonMovementDirectionVector(dir);return opposite.x===-vector.x&&opposite.y===-vector.y;
    })!;
    for(const [body,dir] of [[actor,direction],[other,reverse]] as const) {
      const step=world.inspectStep(body.id,body.tileIndex,dir,{ignoreBodyIds:[...groupIds],ignoreDirectionMode:body===other});
      if(step.blockedReason)return reject(step.blockedReason,[...step.blockingEntityIds]);
    }
  }
  for (const body of pushed) {
    const step = world.inspectStep(body.id, body.tileIndex, direction, { ignoreBodyIds: [...groupIds] });
    if (step.toTileIndex === undefined || step.blockedReason) return reject('blocked', [...step.blockingEntityIds]);
    destinations.set(body.id,step.toTileIndex);
  }
  const cells = new Set<number>();
  const motion = kind === 'push' ? resolveMotion(actor, pushed, stay, direction) : undefined;
  if(stay && motion) motion.params.pushApproachDistance=0;
  const push = motion ? pushMembers(engine, actor, pushed, destinations, vector, motion, duration) : undefined;
  const members: SpatialActionGroup['members'] = push?.members ?? [actor, other].map((body, index) => {
      const peer = index ? actor : other;
      return { actorId: body.id, from: body.tileIndex, to: peer.tileIndex, path: [
        { ...body.pose }, { x: peer.logicalPosition.tileX, y: peer.logicalPosition.tileY },
      ] };
    });
  return admitGroup(engine,kind,members,cells,duration,secondsPerTile,direction,motion,oldTargetMove,includeSwapPresentationDistance,options,push?.plan);
}

function admitGroup(engine:DungeonActionEngine,kind:SpatialActionGroup['kind'],members:SpatialActionGroup['members'],
  cells:Set<number>,duration:number,secondsPerTile:number,direction:DungeonMovementDirection,motion?:PushKinematics,
  oldTargetMove?:DungeonMoveRequest,includeSwapPresentationDistance=true,options?:SwapOptions,plan?:PushPlan):GroupResult {
  const world=engine.traversal;
  const reject=(reason:string,ids:string[]=[]):GroupResult=>({accepted:false,reason,blockingEntityIds:ids});
  const vector = getDungeonMovementDirectionVector(direction);
  const crossingPoints = new Set<number>();
  if (vector.x && vector.y) for (const [i,member] of members.entries()) {
    const dir = i === 0 ? direction : DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS[
      (DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.indexOf(direction)+4)%8];
    for (const tile of world.reservedTiles(member.actorId,member.from)) crossingPoints.add(engine.crossingPoint(tile,dir)!);
  }
  for (const crossingPointIndex of crossingPoints) {
    const conflicts = (owner: string) => owner !== oldTargetMove?.actorId &&
      members.some(m => world.shouldActorsBlock(m.actorId, owner));
    for (const owner of peekBucket(engine.movementReservationsByPoint, crossingPointIndex)?.keys() ?? []) {
      if (conflicts(owner)) return reject('reservation-conflict', [owner]);
    }
    for (const group of engine.storage.groups!.values()) {
      if (group.status === 'running' && group.crossingPoints.includes(crossingPointIndex) &&
        group.members.some(m => conflicts(m.actorId))) return reject('reservation-conflict');
    }
  }
  for (const [index, m] of members.entries()) {
    for (const peer of members.slice(index + 1)) {
      if (world.placementConflict(m.actorId, m.to, peer.actorId, peer.to)) return reject('participants-overlap');
    }
  }
  if (kind === 'swap' && options?.sidestep !== false) {
    const scale = engine.swapPresentationOffset / Math.hypot(vector.x, vector.y);
    members.forEach((member, i) => {
      const side = i ? -scale : scale;
      member.sideOffset = { x: -vector.y * side, y: vector.x * side };
    });
  }
  for (const member of members) {
    for (const anchor of [member.from,member.to]) {
      for (const cell of world.reservedTiles(member.actorId,anchor)) {
        cells.add(cell);
        for (const owner of peekBucket(engine.movementReservationsByTile,cell)?.keys() ?? []) {
          const request = engine.getActiveRequest(owner);
          if (request && owner !== oldTargetMove?.actorId && world.placementConflict(member.actorId,anchor,owner,request.toTileIndex))
            return reject('reservation-conflict',[owner]);
        }
      }
      for (const g of engine.storage.groups!.values()) {
        if (g.status === 'running' && g.members.some(m => world.placementConflict(member.actorId,anchor,m.actorId,m.from)
          || world.placementConflict(member.actorId,anchor,m.actorId,m.to))) return reject('reservation-conflict');
      }
    }
  }
  const id=`${kind}:${engine.storage.nextRequestSequence++}`;
  const group:SpatialActionGroup={id,kind,direction,crossingPoints:[...crossingPoints],elapsed:0,duration,committed:false,members,cells:[...cells],status:'running'};
  if(kind==='push'){
    group.motion=motion;
    group.secondsPerTile=duration;
    const leg=plan??buildPushPlan(motion!.params,duration,0,motion!.slide);
    group.pushPlan=leg;
    group.duration=leg.duration;
    group.segmentEndProgress=leg.ends;
    group.commitProgress=leg.commit;
    if(motion?.resumed)group.contacted=true;
    for(const member of members)engine.pushContacts.forget(member.actorId);
  }
  if(kind==='swap'){group.secondsPerTile=secondsPerTile;group.includeSwapPresentationDistance=includeSwapPresentationDistance;configureSwapTiming(engine,group);}
  engine.storage.groups!.set(id,group);
  if(oldTargetMove)engine.supersedeMoveForSwap(oldTargetMove,id);
  return {accepted:true,actionId:id,durationSeconds:group.duration,blockingEntityIds:[]};
}
// Inertia owns just the launched bodies. Re-admit one cell after each completion,
// so a tile trigger, new blocker or reservation can stop the entire stack.
function continueSlide(engine:DungeonActionEngine,group:SpatialActionGroup,motion:PushKinematics) {
  if(motion.slide+1>=motion.tiles)return;
  const world=engine.traversal,vector=getDungeonMovementDirectionVector(motion.direction);
  const prior=motion.slide?group.members:group.members.slice(1);
  const ignoreBodyIds=prior.map(m=>m.actorId);
  const members:SpatialActionGroup['members']=[];
  const cells=new Set<number>();
  for(const member of prior){
    const body=world.body(member.actorId);
    if(!body?.enabled||!body.pushable||body.mobility!=='movable'||body.tileIndex!==member.to||engine.isBusy(body.id))return;
    const step=world.inspectStep(body.id,body.tileIndex,motion.direction,{ignoreBodyIds});
    if(step.blockedReason||step.toTileIndex===undefined)return;
    const start={...body.pose};
    members.push({actorId:body.id,from:body.tileIndex,to:step.toTileIndex,
      path:[start,{x:start.x+vector.x,y:start.y+vector.y}]});
  }
  admitGroup(engine,'push',members,cells,group.secondsPerTile!,group.secondsPerTile!,motion.direction,{...motion,slide:motion.slide+1});
}

export function advanceSpatialGroups(engine:DungeonActionEngine,delta:number,ready:()=>boolean=()=>true) {
  // A group admitted by a completion listener starts on the next time slice.
  groups: for(const group of [...engine.storage.groups!.values()]) {
    if (!ready()) return;
    if(group.status!=='running')continue;
    // Frame sums can finish a few ulps short of the boundary (e.g. 24 frames at 60 Hz).
    const elapsed = group.elapsed + delta;
    const nextElapsed = group.duration - elapsed <= 1e-9 ? group.duration : elapsed;
    const t = nextElapsed / group.duration;
    const motion = group.recovering ? undefined : group.motion;
    const poses = group.members.map(m => {
      const n=m.path.length-1,scaled=spatialGroupProgress(group,t,n,m);
      const i=Math.min(n-1,Math.floor(scaled)),u=Math.min(1,scaled-i),a=m.path[i],b=m.path[i+1];
      return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};
    });
    if (!group.recovering && !group.committed) {
      const ignoreBodyIds = group.members.map(m => m.actorId);
      const blockers = group.members.flatMap((m, i) => {
        if (m.from === m.to) return [];
        const reverse = group.kind === 'swap' && i === 1;
        const direction = reverse
          ? DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS[(DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS.indexOf(group.direction) + 4) % 8]
          : group.direction;
        return engine.traversal.inspectStep(m.actorId, m.from, direction,
          { ignoreBodyIds, ignoreDirectionMode: reverse }).blockingEntityIds;
      });
      if (blockers.length) {
        group.blockedBy = blockers;
        engine.cancelGroup(group.id);
        continue groups;
      }
    }
    group.elapsed=nextElapsed;
    for(const m of group.members) {
      const body=engine.traversal.body(m.actorId)!;
      body.pose=poses[group.members.indexOf(m)];
      if (t >= 1 && !group.recovering) {
        body.pose = {x:m.to % engine.traversal.map.width, y:Math.floor(m.to/engine.traversal.map.width)};
      }
      const offset=group.recovering?m.recoveryOffset:m.sideOffset;
      const swapParameter=group.kind==='swap'&&!group.recovering?spatialGroupProgress(group,t,1,m):t;
      const weight=t>=1?0:group.recovering?1-t:Math.sin(Math.PI*swapParameter);
      body.presentationOffset=offset&&weight?{x:offset.x*weight,y:offset.y*weight}:undefined;
      if(motion?.offset && !motion.slide && m===group.members[0]){
        // The collider finishes on its grid anchor. Preserve contact in the
        // presented pose until the next step takes over or the input ends.
        const phase=spatialGroupProgress(group,t,m.path.length-1,m);
        const amount=samplePath(group.pushPlan!.offset,phase);
        const vector=getDungeonMovementDirectionVector(motion.direction);
        body.presentationOffset={x:vector.x*amount,y:vector.y*amount};
        if(t>=1)engine.pushContacts.retain(body,group.members.slice(1).map(row=>row.actorId),motion,group.secondsPerTile!);
      }
      engine.projectBody(body);
    }
    if(group.kind==='push'&&!motion?.slide&&!group.recovering&&!group.contacted&&t>=(group.pushPlan?.contact??0)){group.contacted=true;engine.groupChanged(group,'contact');}
    if ((group.kind === 'swap' ? t >= 1 : nextElapsed + 1e-9 >= group.duration * (group.commitProgress ?? .5))
      && !group.committed && !group.recovering) {
      engine.traversal.commitGroup(group.members);
      group.committed = true;
      engine.groupChanged(group, 'committed');
    }
    if(t>=1){
      group.status=group.recovering?'cancelled':'completed';
      engine.groupChanged(group,group.recovering?'cancelled':'completed');
      if(motion&&motion.tiles>1&&ready())continueSlide(engine,group,motion);
    }
  }
}
