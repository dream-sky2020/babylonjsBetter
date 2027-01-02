// Python passes one complete library on stdin. No paths or map data are used as command arguments.
import { readFileSync } from 'node:fs'
import { validateDungeonMapPresetPayload } from './presets.mjs'

const payload = JSON.parse(readFileSync(0, 'utf8'))
const errors = validateDungeonMapPresetPayload(payload)
process.stdout.write(JSON.stringify(errors.slice(0, 50)))
