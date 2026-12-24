import { derive, freshSeed, noise, randomCalls, randomNames, validSeed } from '../random/random.js';

export type CalculationState = { seed: number; worldSeed: number; cursor: number; locals: Record<string, unknown> };
export type CalculationTrace = { node: string; name: string; result: string };
export function createCalculationState(seed = freshSeed(undefined), worldSeed = 1): CalculationState {
  return { seed: validSeed(seed), worldSeed: validSeed(worldSeed), cursor: 0, locals: Object.create(null) };
}
const math = { abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt,
  min: Math.min, max: Math.max, pow: Math.pow, clamp: (x: number, lo: number, hi: number) => Math.min(hi, Math.max(x, lo)) };
export function knownFunction(name: string) {
  return randomNames.has(name) || Object.hasOwn(math, name) || ['len','weightedPick','sample'].includes(name);
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 10000) throw Error('需要长度不超过 10000 的数组');
  return value;
}
export function callDialogueFunction(state: CalculationState, name: string, args: unknown[], trace?: (name: string, value: unknown) => void): unknown {
  if (Object.hasOwn(math,name)) {
    const fn = math[name as keyof typeof math];
    if (!args.every(Number.isFinite) || !args.length || (!['min','max'].includes(name) && args.length !== fn.length)) throw Error('数学函数参数无效');
    const result = (fn as (...values: number[]) => number)(...args as number[]);
    if (!Number.isFinite(result)) throw Error('计算结果超出范围');
    return result;
  }
  if (name === 'len' && args.length === 1) return list(args[0]).length;
  // World noise does not consume the conversation's draw sequence.
  const random = randomCalls(derive(state.seed, state.cursor), undefined, { left: 10000 });
  let result: unknown;
  if (name === 'noise') {
    if (![1,2].includes(args.length) || !args.every(Number.isFinite)) throw Error('noise 需要一或两个坐标');
    result = noise(state.worldSeed, args[0] as number, args[1] as number | undefined);
  } else if (name === 'weightedPick' && args.length === 2) {
    const items = list(args[0]), field = args[1];
    const weights = typeof field === 'string' ? items.map(item =>
      item && typeof item === 'object' && Object.hasOwn(item,field) ? (item as Record<string,unknown>)[field] : undefined) : list(field);
    if (items.length !== weights.length || !weights.every(w => typeof w === 'number' && Number.isFinite(w) && w >= 0)) throw Error('权重必须与列表一一对应且为非负数');
    const total = (weights as number[]).reduce((a,b) => a+b,0);
    if (!Number.isFinite(total) || total <= 0) throw Error('权重总和必须为有限正数');
    let ticket = Number(random('random',[])) * total;
    for (const [i,w] of (weights as number[]).entries()) {
      if (w > 0) result = items[i];
      ticket -= w;
      if (ticket < 0) break;
    }
  } else if (name === 'sample' && args.length === 2) {
    const items = list(args[0]), n = Number(args[1]);
    if (typeof args[1] !== 'number' || !Number.isInteger(n) || n < 0 || n > items.length) throw Error('抽取数超出数组长度');
    result = (random('shuffle',[items]) as unknown[]).slice(0,n);
  } else if (randomNames.has(name)) result = random(name,args);
  else throw Error('函数或参数无效');
  if (name !== 'noise') state.cursor++;
  trace?.(name,result);
  return result;
}
