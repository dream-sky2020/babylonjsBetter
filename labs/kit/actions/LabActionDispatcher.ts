import type { LabKeyboardRouter } from '../keyboard/LabKeyboardRouter.ts';

declare const actionPayload: unique symbol;
export type LabAction<Payload> = Readonly<{ id: string; label: string; [actionPayload]?: readonly [Payload] }>;

export function defineLabAction<Payload = void>(id: string, label: string): LabAction<Payload> {
  return Object.freeze({ id, label });
}

export type LabActionSource = 'keyboard' | 'ui';
export type LabActionOutcome = Readonly<{ status: 'handled' | 'ignored' | 'blocked' | 'error'; reason?: string }>;
export type LabActionRecord = LabActionOutcome & Readonly<{
  sequence: number; actionId: string; source: LabActionSource; ownerId?: string;
}>;

type Registration = Readonly<{
  action: LabAction<unknown>; ownerId: string; handle(payload: unknown, source: LabActionSource): LabActionOutcome;
}>;

/** A Lab owns one synchronous dispatcher. Keyboard locks also gate UI actions. */
export class LabActionDispatcher {
  private readonly registrations = new Map<string, Registration>();
  private readonly listeners = new Set<() => void>();
  private readonly history: LabActionRecord[] = [];
  private readonly keyboard: Pick<LabKeyboardRouter, 'getLocks' | 'subscribeLocks'>;
  private readonly offLocks: () => void;
  private sequence = 0;

  constructor(keyboard: Pick<LabKeyboardRouter, 'getLocks' | 'subscribeLocks'>) {
    this.keyboard = keyboard;
    this.offLocks = keyboard.subscribeLocks(() => this.notify());
  }

  register<Payload>(action: LabAction<Payload>, ownerId: string,
    handle: (payload: NoInfer<Payload>, source: LabActionSource) => LabActionOutcome): () => void {
    if (this.registrations.has(action.id)) throw new Error(`玩家动作“${action.id}”已注册。`);
    const registration: Registration = { action, ownerId, handle: (payload, source) => handle(payload as Payload, source) };
    this.registrations.set(action.id, registration);
    this.notify();
    return () => {
      if (this.registrations.get(action.id) !== registration) return;
      this.registrations.delete(action.id);
      this.notify();
    };
  }

  dispatch<Payload>(action: LabAction<Payload>, source: LabActionSource, payload: NoInfer<Payload>): LabActionOutcome {
    const registration = this.registrations.get(action.id);
    const blockers = this.getLocks().filter(entry => !entry.allowActions.includes(action.id));
    let outcome: LabActionOutcome;
    if (registration?.action !== action) outcome = { status: 'ignored', reason: '当前 Lab 未注册该动作' };
    else if (blockers.length) outcome = { status: 'blocked', reason: blockers.map(entry => entry.label).join('、') };
    else {
      try {
        outcome = registration.handle(payload, source);
      } catch (error) {
        outcome = { status: 'error', reason: error instanceof Error ? error.message : String(error) };
      }
    }
    this.history.push(Object.freeze({ sequence: ++this.sequence, actionId: action.id, source, ownerId: registration?.ownerId, ...outcome }));
    if (this.history.length > 100) this.history.shift();
    this.notify();
    return outcome;
  }

  getActions() {
    return [...this.registrations.values()].map(({ action, ownerId }) => ({ id: action.id, label: action.label, ownerId }));
  }

  getLocks() { return this.keyboard.getLocks(); }
  get records(): readonly LabActionRecord[] { return this.history; }

  clearRecords(): void {
    this.history.length = 0;
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.offLocks();
    this.registrations.clear();
    this.history.length = 0;
    this.listeners.clear();
  }

  private notify(): void { this.listeners.forEach(listener => listener()); }
}
