import { cpSync, readFileSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const src = resolve(process.argv[2] || String.raw`D:\SteamLibrary\steamapps\common\RPG Maker MZ`, 'newdata')
const dest = resolve(import.meta.dirname, '../mz-local')
const animations = JSON.parse(readFileSync(join(src, 'data/Animations.json'))).filter(Boolean)
const sounds = new Set(animations.flatMap(a => a.soundTimings.map(t => t.se.name)))
const files = [
  'data/Animations.json', 'data/Skills.json',
  'img/enemies/Goblin.png', 'img/battlebacks1/Grassland.png', 'img/battlebacks2/Forest.png',
  ...['core','managers','sprites'].map(name => 'js/rmmz_' + name + '.js'),
  ...['pixi.js','effekseer.min.js','effekseer.wasm','vorbisdecoder.js'].map(name => 'js/libs/' + name),
  ...Array.from(sounds, name => 'audio/se/' + name + '.ogg'),
  ...readdirSync(join(src,'effects'), {recursive:true, withFileTypes:true})
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath,entry.name).slice(src.length+1))
]
for (const a of animations) assert(files.includes(join('effects',a.effectName+'.efkefc')),a.effectName)
for (const name of files) {
  const from = join(src,name), to = join(dest,name)
  cpSync(from,to)
  assert(readFileSync(from).equals(readFileSync(to)),name)
}
console.log({animations: animations.length, sounds: sounds.size, cues: animations.reduce((n,a)=>n+a.soundTimings.length,0), verified:files.length})
