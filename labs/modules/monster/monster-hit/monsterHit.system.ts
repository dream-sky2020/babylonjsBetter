import { createMonsterHitPanel } from './monsterHit.panel';
import { Color3 } from '@babylonjs/core';
import { MonsterHitController } from '@/core/monster/visual/MonsterHitController';
import type { LabModule } from '@/labs/kit';
import { MONSTER_SELECTION } from '../monsterVisual.memory';
import { MONSTER_VISUAL_SERVICE } from '../monster-visual/monsterVisual.service';
import { monsterBattlefieldChanged, monsterSelectionChanged, monsterVisualActionChanged } from '../monsterVisual.protocol';
import { persistMonsterState } from '../monsterModuleState';
import { MONSTER_HIT_SETTINGS } from './monsterHit.memory';
import { monsterHitCommand, monsterHitSettingsCommand } from './monsterHit.protocol';

export const setupMonsterHitSystem: LabModule['setup'] = context => {
  const visual = context.services.get(MONSTER_VISUAL_SERVICE), uninstall = visual.runtime.installCapability(MonsterHitController), hit = visual.runtime.hit;
  const offAction = visual.registerAction('hit', id => id ? hit.stopMonsterHit(id) : hit.stopAllHits());
  const settings = context.memory.acquire(MONSTER_HIT_SETTINGS), selection = context.memory.acquire(MONSTER_SELECTION);
  const {
    duration, amplitude, frequency, strength, color,
    panel,
    bindActions,
  } = createMonsterHitPanel(context);
  let started = false;
  const render = () => {
    const value = settings.current; duration.value = String(value.durationMs); amplitude.value = String(value.shakeAmplitude);
    frequency.value = String(value.shakeFrequency); strength.value = String(value.overlayStrength); color.value = value.color;
    play.disabled = !selection.current.selectedId;
  };
  const state = persistMonsterState(context, 'monster-hit', 'settings', MONSTER_HIT_SETTINGS, settings, () => { if (started) { visual.cancel(undefined, 'hit'); render(); } });
  context.communication.handle(monsterHitSettingsCommand, patch => { settings.replace({ ...settings.current, ...patch }); state.changed(); render(); });
  context.communication.handle(monsterHitCommand, command => {
    visual.assertPlayable(command.monsterId);
    visual.begin(command.monsterId, 'hit', done => { visual.sync(); return hit.playMonsterHit(command.monsterId,
      { ...settings.current, color: Color3.FromHexString(settings.current.color) }, done); });
  });
  const saveInputs = () => context.communication.request(monsterHitSettingsCommand, { durationMs: Number(duration.value), shakeAmplitude: Number(amplitude.value),
    shakeFrequency: Number(frequency.value), overlayStrength: Number(strength.value), color: color.value });
  for (const input of [duration, amplitude, frequency, strength, color]) input.addEventListener('change', () => void panel.run(saveInputs));
  const play = bindActions({
    play: async () => { await saveInputs(); await context.communication.request(monsterHitCommand, { monsterId: selection.current.selectedId }); },
    reset: () => { visual.cancel(selection.current.selectedId || undefined, 'hit'); visual.sync(); },
  });
  context.communication.on(monsterBattlefieldChanged, render); context.communication.on(monsterSelectionChanged, render);
  context.communication.on(monsterVisualActionChanged, event => { if (event.kind === 'hit') { panel.status.textContent = '受击 · ' + event.outcome; panel.status.dataset.outcome = event.outcome; } });
  const rememberedSettings = panel.rememberState(settings, MONSTER_HIT_SETTINGS, [
    [duration, 'durationMs'], [amplitude, 'shakeAmplitude'], [frequency, 'shakeFrequency'], [strength, 'overlayStrength'], [color, 'color'],
  ], () => started, () => { state.changed(); if (started) render(); });
  return { start() { started = true; render(); }, dispose() { rememberedSettings.dispose(); started = false; offAction(); uninstall(); state.dispose(); panel.root.remove(); } };
};
