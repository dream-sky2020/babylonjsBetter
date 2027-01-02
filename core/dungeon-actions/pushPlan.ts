import type { PushParameters } from './pushMotion.ts';

/** Presentation spacing in tiles, independent of all grid blocking rules. */
export const PUSH_APPROACH_LIMIT = 0.45;

export type PushPlan = {
  actor: number[];
  target: number[];
  offset: number[];
  phases: string[];
  ends: number[];
  duration: number;
  contact: number;
  commit: number;
  curve: PushParameters['pushCurve'];
};
export function pushProgress(plan: PushPlan, t: number) {
  if (t >= 1) return plan.ends.length;
  let start = 0;
  for (const [i, end] of plan.ends.entries()) {
    if (t < end) {
      const u = Math.max(0, (t - start) / (end - start));
      if (plan.curve === 'easeIn') return i + u * u;
      if (plan.curve === 'easeOut') return i + u * (2 - u);
      if (plan.curve === 'easeInOut') return i + u * u * (3 - 2 * u);
      return i + u;
    }
    start = end;
  }
  return plan.ends.length;
}
export function samplePath(points: number[], progress: number) {
  const i = Math.min(points.length - 2, Math.floor(progress));
  return points[i] + (points[i + 1] - points[i]) * (progress - i);
}

// All distances are in cells along the push direction. Only the final offset is cosmetic.
export function buildPushPlan(
  p: PushParameters,
  seconds: number,
  clearance = PUSH_APPROACH_LIMIT,
  slide = 0,
  resumed = false,
): PushPlan {
  const gap = slide ? 0 : Math.min(p.pushApproachDistance, Math.max(0, clearance));
  const keep = p.pushFollow && p.pushKeepContact && p.pushFollowDelay === 0 && !slide;
  const initial = resumed && keep ? gap : 0;
  const actor = [0],
    target = [0],
    offset = [initial],
    ends: number[] = [],
    phases: string[] = [];
  let duration = 0;
  function add(label: string, time: number, a: number, b: number, o = 0) {
    if (time <= 0) return;
    duration += time;
    ends.push(duration);
    phases.push(label);
    actor.push(a);
    target.push(b);
    offset.push(o);
  }
  const speed =
    p.pushSpeed *
    (p.pushFollow ? 1 : p.pushTargetSpeed) *
    Math.max(p.pushMinSpeed, (1 - p.pushDeceleration) ** slide);
  const approach = resumed ? 0 : gap;
  add('接近', (approach * seconds) / p.pushContactSpeed, approach, 0);
  const contact = duration;
  if (!slide && !resumed) add('停顿', p.pushPause, approach, 0, initial);
  const driveStart = duration;
  const follow = p.pushFollow && !slide;
  const distance = follow && !keep ? 1 - gap : 1;
  const drive = (distance * seconds) / speed;
  const delay = follow ? p.pushFollowDelay : 0;
  // Split at each change in velocity to interpolate each segment independently.
  let last = 0;
  for (const time of [...new Set([delay, drive, delay + drive])].sort((a, b) => a - b)) {
    const a = drive ? Math.min(1, Math.max(0, (time - delay) / drive)) : 1;
    const b = drive ? Math.min(1, time / drive) : 1;
    add(
      slide ? '滑行' : time <= delay ? '等待跟进' : last >= drive ? '跟进' : '推动',
      time - last,
      approach + ((follow ? 1 : 0) - approach) * a,
      distance * b,
      keep ? initial + (gap - initial) * a : 0,
    );
    last = time;
  }
  if (distance < 1) add('分离', ((1 - distance) * seconds) / p.pushReleaseSpeed, 1, 1);
  const commit = distance < 1 ? Math.max(duration * 0.5, driveStart) : (duration + driveStart) * 0.5;
  return {
    actor,
    target,
    offset,
    phases,
    ends: ends.map((x) => x / duration),
    duration,
    contact: contact / duration,
    commit: commit / duration,
    curve: p.pushCurve,
  };
}

export function buildPushPreview(p: PushParameters, seconds = 0.6, clearance = PUSH_APPROACH_LIMIT, steps = 1) {
  const legs: { plan: PushPlan; start: number; actor: number; target: number }[] = [];
  let elapsed = 0,
    actor = 0,
    target = 1;
  const slideCount = p.pushGlide ? p.pushSlideTiles : 1;
  const count = slideCount > 1 ? slideCount : p.pushFollow ? steps : 1;
  for (let i = 0; i < count; i++) {
    const slide = slideCount > 1 ? i : 0;
    const plan = buildPushPlan(
      p,
      seconds,
      clearance,
      slide,
      !!i && !slide && p.pushKeepContact && !p.pushFollowDelay,
    );
    legs.push({ plan, start: elapsed, actor, target });
    elapsed += plan.duration;
    actor += plan.actor.at(-1)!;
    target++;
  }
  const offset = legs[0].plan.offset.at(-1)!;
  const release = (seconds * offset) / p.pushReleaseSpeed;
  const duration = slideCount > 1 ? Math.max(elapsed, legs[0].plan.duration + release) : elapsed + release;
  function sample(time: number) {
    const t = Math.min(duration, Math.max(0, time));
    const leg = legs.find((l) => t < l.start + l.plan.duration) ?? legs.at(-1)!;
    const progress = pushProgress(leg.plan, (t - leg.start) / leg.plan.duration);
    let visual = samplePath(leg.plan.offset, progress);
    if (release && t >= legs[0].plan.duration && slideCount > 1)
      visual = offset * Math.max(0, 1 - (t - legs[0].plan.duration) / release);
    else if (release && t >= elapsed) visual = offset * Math.max(0, 1 - (t - elapsed) / release);
    return {
      actor: leg.actor + samplePath(leg.plan.actor, progress) + visual,
      target: leg.target + samplePath(leg.plan.target, progress),
      phase:
        t >= duration
          ? '完成'
          : t >= elapsed
            ? '归位'
            : leg.plan.phases[Math.min(leg.plan.phases.length - 1, Math.floor(progress))],
    };
  }
  return { duration, cells: count + 2, sample };
}
