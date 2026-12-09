import { createDialoguePresetRepository } from '@/core/dialogue-map/dialogueMapPresetRepository'
import catalog from '../../../config/cardConsolePresets/index.json'

const bundledPresets = import.meta.glob<unknown>([
  '../../../config/cardConsolePresets/*.json',
  '!../../../config/cardConsolePresets/index.json',
], { import: 'default' })

export const cardPresets = createDialoguePresetRepository('/api/card-console-presets', catalog, bundledPresets)
