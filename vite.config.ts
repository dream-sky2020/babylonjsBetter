import { labSourceViewer } from './codex-tools/labSourceViewer.ts'
import { writeSceneEnvironmentPreset, readSceneEnvironmentPresets } from './codex-tools/sceneEnvironmentPresetStore.ts'
import { handleUiPreviewPresetRequest } from './codex-tools/uiPreviewPresetStore.ts'
import { skillPresetRequest, skillManifest } from './codex-tools/skillPresetStore.mjs'
import { defineConfig, type Plugin } from 'vite'
import { labNavigationPlugin } from './codex-tools/labNavigation.ts'
import { createBackendHandler } from './nodejs/server.mjs'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'
import fsp from 'fs/promises'
import { parseSceneEnvironmentPresetLibrary } from './core/scene/sceneEnvironment.parser.ts'
import { parseWeaponLibrary } from './core/model/preset/firstPersonWeaponPreset.ts'

const CONFIG_ROUTE = '/config'
const CONFIG_DIR = path.resolve(__dirname, 'config')
const SKILL_PRESETS = path.join(CONFIG_DIR, 'skillEffects')
const LAB_CONFIG_DIR = path.resolve(CONFIG_DIR, 'labs')
const RESOURCE_DIR = path.resolve(__dirname, 'public/resources')
const PUBLIC_DIR = path.resolve(__dirname, 'public')
const DUNGEON_MAP_PRESETS_DIR = path.resolve(CONFIG_DIR, 'dungeonMapPresets')
const DIALOGUE_MAP_PRESETS_DIR = path.resolve(CONFIG_DIR, 'dialogueMapPresets')
const CARD_CONSOLE_PRESETS_DIR = path.resolve(CONFIG_DIR, 'cardConsolePresets')
const UI_PREVIEW_PRESETS_DIR = path.resolve(CONFIG_DIR, 'uiPreviewPresets')
const FIRST_PERSON_WEAPON_PRESETS_PATH = path.resolve(CONFIG_DIR, 'firstPersonWeaponPresets.json')
const SCENE_ENVIRONMENT_PRESETS_PATH = path.resolve(CONFIG_DIR, 'sceneEnvironmentPresets')
const ANIMATION_SCENE_PRESETS_PATH = path.resolve(CONFIG_DIR, 'animationScenePresets.json')

const collectPublicAssets = async (dir = PUBLIC_DIR): Promise<string[]> => {
  if (!fs.existsSync(dir)) return []
  const entries = await fsp.readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(entries.map(async (entry) => {
    const absPath = path.join(dir, entry.name)
    if (entry.isDirectory()) return collectPublicAssets(absPath)
    if (!entry.isFile()) return []
    const relativePath = path.relative(PUBLIC_DIR, absPath).split(path.sep).map(encodeURIComponent).join('/')
    return [`/${relativePath}`]
  }))
  return nested.flat().sort((left, right) => left.localeCompare(right))
}

const collectResourceAssets = async (): Promise<string[]> =>
  (await collectPublicAssets(RESOURCE_DIR)).filter((asset) => asset.startsWith('/resources/'))

const collectModelAssets = async (): Promise<string[]> =>
  (await collectPublicAssets()).filter((asset) => /\.(?:glb|gltf|fbx)$/i.test(asset))

const copyDir = async (srcDir: string, destDir: string): Promise<void> => {
  await fsp.mkdir(destDir, { recursive: true })
  const entries = await fsp.readdir(srcDir, { withFileTypes: true })
  await Promise.all(entries.map(async (entry) => {
    const srcPath = path.join(srcDir, entry.name)
    if (srcPath === path.join(UI_PREVIEW_PRESETS_DIR, 'scripts')) return // bundled by the script registry
    const destPath = path.join(destDir, entry.name)
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath)
      return
    }
    await fsp.copyFile(srcPath, destPath)
  }))
}

const contentTypeFromExt = (pathname: string): string => {
  const ext = path.extname(pathname).toLowerCase()
  if (ext === '.json') return 'application/json; charset=utf-8'
  if (ext === '.txt' || ext === '.md') return 'text/plain; charset=utf-8'
  if (ext === '.csv') return 'text/csv; charset=utf-8'
  if (ext === '.png') return 'image/png'
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.svg') return 'image/svg+xml'
  return 'application/octet-stream'
}

const MODEL_ASSETS_MODULE_ID = 'virtual:app-model-assets'
const RESOLVED_MODEL_ASSETS_MODULE_ID = '\0' + MODEL_ASSETS_MODULE_ID
const RESOURCE_ASSETS_MODULE_ID = 'virtual:app-resource-assets'
const RESOLVED_RESOURCE_ASSETS_MODULE_ID = '\0' + RESOURCE_ASSETS_MODULE_ID
const PUBLIC_ASSETS_MODULE_ID = 'virtual:app-public-assets'
const RESOLVED_PUBLIC_ASSETS_MODULE_ID = '\0' + PUBLIC_ASSETS_MODULE_ID

const sharedConfigPlugin = (): Plugin => ({
  name: 'shared-config-public-bridge',
  resolveId(id: string) {
    if (id === MODEL_ASSETS_MODULE_ID) return RESOLVED_MODEL_ASSETS_MODULE_ID
    if (id === RESOURCE_ASSETS_MODULE_ID) return RESOLVED_RESOURCE_ASSETS_MODULE_ID
    if (id === PUBLIC_ASSETS_MODULE_ID) return RESOLVED_PUBLIC_ASSETS_MODULE_ID
    return null
  },
  async load(id: string) {
    if (id === RESOLVED_MODEL_ASSETS_MODULE_ID) return `export default ${JSON.stringify(await collectModelAssets())}`
    if (id === RESOLVED_RESOURCE_ASSETS_MODULE_ID) return `export default ${JSON.stringify(await collectResourceAssets())}`
    if (id === RESOLVED_PUBLIC_ASSETS_MODULE_ID) return `export default ${JSON.stringify(await collectPublicAssets())}`
    return null
  },
  hotUpdate: {
    // Vite 8 的 import.meta.glob 会在文件 create/delete 后追加受影响模块；
    // 使用 post hook 才能在内置 glob hook 之后阻止整页刷新。
    order: 'post',
    handler({ file, type, modules }) {
      const changedPath = path.resolve(file)
      // Authored Lab parameters are loaded explicitly at startup. Saving them
      // must never replace the current scene, including atomic create/delete writes.
      if (changedPath === LAB_CONFIG_DIR || changedPath.startsWith(`${LAB_CONFIG_DIR}${path.sep}`)) return []
      if (type !== 'update' && changedPath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
        const manifest = this.environment.moduleGraph.getModuleById(RESOLVED_PUBLIC_ASSETS_MODULE_ID)
        if (manifest) {
          this.environment.moduleGraph.invalidateModule(manifest)
          return [...new Set([...modules, manifest])]
        }
      }
      if (changedPath === path.resolve(CONFIG_DIR, 'firstPersonWeaponPresets.json')) return []
      if (changedPath === ANIMATION_SCENE_PRESETS_PATH || changedPath === SCENE_ENVIRONMENT_PRESETS_PATH) return []
      if (changedPath.startsWith(`${SCENE_ENVIRONMENT_PRESETS_PATH}${path.sep}`)) return []
      if (changedPath === DUNGEON_MAP_PRESETS_DIR
        || changedPath.startsWith(`${DUNGEON_MAP_PRESETS_DIR}${path.sep}`)) return []
      if (changedPath === DIALOGUE_MAP_PRESETS_DIR
        || changedPath.startsWith(`${DIALOGUE_MAP_PRESETS_DIR}${path.sep}`)) return []
      if (changedPath === CARD_CONSOLE_PRESETS_DIR
        || changedPath.startsWith(`${CARD_CONSOLE_PRESETS_DIR}${path.sep}`)) return []
      // Static component helpers must propagate to their React importers.
      if (changedPath.startsWith(path.join(UI_PREVIEW_PRESETS_DIR, 'scripts') + path.sep) && changedPath.endsWith('.logic.ts')) return
      if (changedPath.startsWith(`${UI_PREVIEW_PRESETS_DIR}${path.sep}`)) return []
      if (changedPath === SKILL_PRESETS || changedPath.startsWith(SKILL_PRESETS + path.sep)) return []
      return undefined
    },
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = req.url ?? ''
      const pathname = url.split('?')[0]
      if (pathname === '/api/ui-scripts') {
        void import('./codex-tools/uiScriptStore.ts').then(({uiScriptStore})=>uiScriptStore(req,res,path.join(UI_PREVIEW_PRESETS_DIR,'scripts')))
        return
      }
      if (pathname === '/api/skill-effects') {
        void skillPresetRequest(req, res, SKILL_PRESETS)
        return
      }
      if (pathname === '/api/dialogue-preview-presets') {
        void handleUiPreviewPresetRequest(req, res, UI_PREVIEW_PRESETS_DIR)
        return
      }
      if (pathname === '/api/first-person-weapon-presets') {
        void (async () => {
          const sendJson = (statusCode: number, payload: unknown) => {
            res.statusCode = statusCode
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(payload))
          }
          try {
            if (req.method === 'GET') {
              const raw = JSON.parse(await fsp.readFile(FIRST_PERSON_WEAPON_PRESETS_PATH, 'utf8')) as unknown
              parseWeaponLibrary(raw)
              sendJson(200, { success: true, count: Object.keys(raw as object).length, data: raw, valid: true })
              return
            }
            if (req.method !== 'PUT') {
              sendJson(405, { success: false, message: 'method not allowed' })
              return
            }
            const chunks: Buffer[] = []
            let byteLength = 0
            for await (const chunk of req) {
              const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
              byteLength += buffer.length
              if (byteLength > 5 * 1024 * 1024) throw new Error('payload too large')
              chunks.push(buffer)
            }
            const library = parseWeaponLibrary(JSON.parse(Buffer.concat(chunks).toString('utf8')))
            const tempPath = `${FIRST_PERSON_WEAPON_PRESETS_PATH}.tmp`
            await fsp.writeFile(tempPath, JSON.stringify(library, null, 2) + '\n', 'utf8')
            await fsp.rename(tempPath, FIRST_PERSON_WEAPON_PRESETS_PATH)
            sendJson(200, { success: true, count: Object.keys(library).length, path: FIRST_PERSON_WEAPON_PRESETS_PATH })
          } catch (error) {
            sendJson(400, { success: false, message: error instanceof Error ? error.message : String(error) })
          }
        })()
        return
      }
      if (pathname === '/api/scene-environment-presets') {
        void (async () => {
          const sendJson = (statusCode: number, payload: unknown) => {
            res.statusCode = statusCode
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(payload))
          }
          try {
            if (req.method === 'GET') {
              const raw = await readSceneEnvironmentPresets(SCENE_ENVIRONMENT_PRESETS_PATH)
              parseSceneEnvironmentPresetLibrary(raw)
              sendJson(200, { success: true, count: Object.keys(raw as object).length, data: raw, valid: true })
              return
            }
            if (req.method !== 'PUT') {
              sendJson(405, { success: false, message: 'method not allowed' })
              return
            }
            const chunks: Buffer[] = []
            let byteLength = 0
            for await (const chunk of req) {
              const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
              byteLength += buffer.length
              if (byteLength > 5 * 1024 * 1024) throw new Error('payload too large')
              chunks.push(buffer)
            }
            const library = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            await writeSceneEnvironmentPreset(SCENE_ENVIRONMENT_PRESETS_PATH, library.presetKey, library.declaration, library.create === true)
            sendJson(200, { success: true, presetKey: library.presetKey })
          } catch (error) {
            sendJson(400, { success: false, message: error instanceof Error ? error.message : String(error) })
          }
        })()
        return
      }
      if (pathname === '/api/model-assets') {
        void collectModelAssets().then((assets) => {
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ assets }))
        }).catch((error: unknown) => {
          res.statusCode = 500
          res.end(error instanceof Error ? error.message : String(error))
        })
        return
      }
      if (!url.startsWith(CONFIG_ROUTE)) {
        next()
        return
      }
      // `import.meta.glob('../../config/*.json')` 会让 Vite 以
      // `/config/name.json?import` 请求 JSON 模块。此类请求必须继续交给
      // Vite 的 JSON 插件转换成 JavaScript；这里只处理普通资源读取。
      const query = url.includes('?') ? new URL(url, 'http://localhost').searchParams : null
      if (query?.has('import') || (pathname.startsWith('/config/uiPreviewPresets/scripts/') && pathname.endsWith('.ts'))) {
        next()
        return
      }
      const rawPath = url.split('?')[0]
      const relPath = decodeURIComponent(rawPath.slice(CONFIG_ROUTE.length)).replace(/^\/+/, '')
      const absPath = path.resolve(CONFIG_DIR, relPath)
      if (!absPath.startsWith(CONFIG_DIR)) {
        res.statusCode = 403
        res.end('Forbidden')
        return
      }
      if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
        res.statusCode = 404
        res.end('Not Found')
        return
      }
      res.setHeader('Content-Type', contentTypeFromExt(absPath))
      fs.createReadStream(absPath).pipe(res)
    })
    server.middlewares.use(createBackendHandler({
      root: server.config.root,
      servePublicResources: false,
    }))
  },
  async writeBundle(options) {
    const outDir = options.dir ?? path.resolve(__dirname, 'dist')
    if (fs.existsSync(CONFIG_DIR)) {
      const outDataDir = path.join(outDir, 'config')
      await copyDir(CONFIG_DIR, outDataDir)
      const skills=await skillManifest(SKILL_PRESETS)
      await fsp.writeFile(path.join(outDataDir,'skillEffects.json'),JSON.stringify(skills,null,2),'utf8')
    }
    await fsp.writeFile(
      path.join(outDir, 'model-assets.json'),
      JSON.stringify({ assets: await collectModelAssets() }, null, 2),
      'utf8'
    )
  }
})

// Use the merged server options, including CLI and createServer overrides.
// With automatic port selection the actual port is not known until listen().
const isolateDevCache: Plugin = {
  name: 'isolate-dev-cache',
  apply: 'serve',
  config(config) {
    if (config.cacheDir) return
    const server = config.server
    const key = server?.strictPort && server.port && server.host === '127.0.0.1'
      ? String(server.port)
      : `auto-${process.pid}`
    return { cacheDir: `node_modules/.cache/vite-dev-${key}` }
  },
}

// https://vite.dev/config/
export default defineConfig({
  // 正式构建由 Electron/file:// 直接打开；所有入口必须使用相对资源路径。
  base: './',
  // Each Lab is a real HTML entry. Missing pages must not silently serve the homepage.
  appType: 'mpa',
  define: { 'import.meta.env.VITE_SAME_ORIGIN_DEV_BACKEND': true },
  plugins: [isolateDevCache, {
    name: 'ui-script-decorators',
    enforce: 'pre',
    async transform(code,id) {
      const file = id.split('?')[0]
      if (!file.includes('/config/uiPreviewPresets/scripts/') || !file.endsWith('.ts') || id.includes('?raw')) return
      // Lower standard TS decorators before the browser sees them, including dev mode.
      const ts = await import('typescript')
      const result = ts.transpileModule(code, { fileName:file, compilerOptions:{
        target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext, sourceMap:true, inlineSources:true
      }})
      return {code:result.outputText,map:JSON.parse(result.sourceMapText!)}
    }
  }, react(), labSourceViewer(), labNavigationPlugin(), sharedConfigPlugin()],
  server: {
    // Use the same loopback address as verification clients. Separate ::1/127.0.0.1
    // listeners can otherwise share port 1184 and corrupt each other's optimizer cache.
    host: '127.0.0.1',
    port: 1184, // 将端口设置为你想要的数字
    strictPort: true, // 如果端口被占用，直接报错退出，而不是自动切换到下一个端口
    open: true, // 项目启动后自动在浏览器打开
    hmr: true,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/saves/**'] },
    watch: { ignored: ['**/saves/**'] },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname),        // 基础别名
      '@shared': path.resolve(__dirname, 'shared'),
      '@app-types': path.resolve(__dirname, 'types'), // types 别名
      '@app-config': path.resolve(__dirname, 'config'),  // ← 新增
    }
  },
  build: {
    rollupOptions: {
      input: {
        // 导航入口
        index: path.resolve(__dirname, 'index.html'),
        // 组合式 Lab
        dungeonInteractionLab: path.resolve(__dirname, 'labs/composable/dungeon-interaction-lab/index.html'),
        skillEffectTestLab: path.resolve(__dirname, 'labs/composable/skill-effect-test-lab/index.html'),
        dialogueTestLab: path.resolve(__dirname, 'labs/composable/dialogue-test-lab/index.html'),
        dungeonSceneLoaderLab: path.resolve(__dirname, 'labs/composable/dungeon-scene-loader-lab/index.html'),
        dungeonUiOverlayLab: path.resolve(__dirname, 'labs/composable/dungeon-ui-overlay-lab/index.html'),
        dungeonRuntimeSaveSwitchingLab: path.resolve(__dirname, 'labs/composable/dungeon-runtime-save-switching-lab/index.html'),
        dungeonObstacleLab: path.resolve(__dirname, 'labs/composable/dungeon-obstacle-lab/index.html'),
        dungeonPlayerSpawnLab: path.resolve(__dirname, 'labs/composable/dungeon-player-spawn-lab/index.html'),
        dungeonPlayerMovementLab: path.resolve(__dirname, 'labs/composable/dungeon-player-movement-lab/index.html'),
        dungeonFirstPersonCameraLab: path.resolve(__dirname, 'labs/composable/dungeon-first-person-camera-lab/index.html'),
        dungeonOverheadViewLab: path.resolve(__dirname, 'labs/composable/dungeon-overhead-view-lab/index.html'),
        dungeonArtTuningLab: path.resolve(__dirname, 'labs/composable/dungeon-art-tuning-lab/index.html'),
        dungeonMinimapLab: path.resolve(__dirname, 'labs/composable/dungeon-minimap-lab/index.html'),
        dungeonTransitionLab: path.resolve(__dirname, 'labs/composable/dungeon-transition-lab/index.html'),
        dungeonSpatialActionsLab: path.resolve(__dirname, 'labs/composable/dungeon-spatial-actions-lab/index.html'),
        dungeonAgentLab: path.resolve(__dirname, 'labs/composable/dungeon-agent-lab/index.html'),
        combatUiComposableLab: path.resolve(__dirname, 'labs/composable/combat-ui-lab/index.html'),
        monsterVisualComposableLab: path.resolve(__dirname, 'labs/composable/monster-visual-lab/index.html'),
        monsterDissolveComposableLab: path.resolve(__dirname, 'labs/composable/monster-dissolve-lab/index.html'),
        // 普通 Lab
        dungeonMinimapTestLab: path.resolve(__dirname, 'labs/standalone/dungeon-minimap-test-lab/index.html'),
        bottomPixelPanelTestLab: path.resolve(__dirname, 'labs/standalone/bottom-pixel-panel-test-lab/index.html'),
        clashLab: path.resolve(__dirname, 'labs/draggable/clash-lab/index.html'),
        legacyClashLab: path.resolve(__dirname, 'labs/standalone/clash-lab/index.html'),
        legacyClashEditor: path.resolve(__dirname, 'labs/standalone/clash-lab/editor.html'),
        legacyClashGrid: path.resolve(__dirname, 'labs/standalone/clash-lab/grid.html'),
        legacyEquipmentLab: path.resolve(__dirname, 'labs/standalone/equipment-lab/index.html'),
        legacyEquipmentEditor: path.resolve(__dirname, 'labs/standalone/equipment-lab/editor.html'),
        legacyEquipmentGrid: path.resolve(__dirname, 'labs/standalone/equipment-lab/grid.html'),
        legacyWarehouseLab: path.resolve(__dirname, 'labs/standalone/warehouse-lab/index.html'),
        legacyWarehouseEditor: path.resolve(__dirname, 'labs/standalone/warehouse-lab/editor.html'),
        legacyWarehouseGrid: path.resolve(__dirname, 'labs/standalone/warehouse-lab/grid.html'),
        legacyPressTurnLab: path.resolve(__dirname, 'labs/standalone/press-turn-lab/index.html'),
        legacyPressTurnEditor: path.resolve(__dirname, 'labs/standalone/press-turn-lab/editor.html'),
        legacyPressTurnGrid: path.resolve(__dirname, 'labs/standalone/press-turn-lab/grid.html'),
        clashPuckEditor: path.resolve(__dirname, 'labs/draggable/clash-lab/editor.html'),
        clashGridWorkspace: path.resolve(__dirname, 'labs/draggable/clash-lab/grid.html'),
        equipmentLab: path.resolve(__dirname, 'labs/draggable/equipment-lab/index.html'),
        equipmentEditor: path.resolve(__dirname, 'labs/draggable/equipment-lab/editor.html'),
        equipmentGrid: path.resolve(__dirname, 'labs/draggable/equipment-lab/grid.html'),
        warehouseLab: path.resolve(__dirname, 'labs/draggable/warehouse-lab/index.html'),
        warehouseEditor: path.resolve(__dirname, 'labs/draggable/warehouse-lab/editor.html'),
        warehouseGrid: path.resolve(__dirname, 'labs/draggable/warehouse-lab/grid.html'),
        pressTurnLab: path.resolve(__dirname, 'labs/draggable/press-turn-lab/index.html'),
        pressTurnEditor: path.resolve(__dirname, 'labs/draggable/press-turn-lab/editor.html'),
        pressTurnGrid: path.resolve(__dirname, 'labs/draggable/press-turn-lab/grid.html'),
        combatTestRedirect: path.resolve(__dirname, 'labs/standalone/battle-lab/combat-test.html'),
        spriteDissolveEffectLab: path.resolve(__dirname, 'labs/standalone/sprite-dissolve-effect-lab/index.html'),
        numberSpriteLab: path.resolve(__dirname, 'labs/standalone/number-sprite-lab/index.html'),
        exclamationMarkLab: path.resolve(__dirname, 'labs/standalone/exclamation-mark-lab/index.html'),
        monsterExclamationPositionLab: path.resolve(__dirname, 'labs/standalone/monster-exclamation-position-lab/index.html'),
        monsterSpecialStatusPositionLab: path.resolve(__dirname, 'labs/standalone/monster-special-status-position-lab/index.html'),
        stripesConfigLab: path.resolve(__dirname, 'labs/standalone/stripes-config-lab/index.html'),
        stripesConfigGallery: path.resolve(__dirname, 'labs/standalone/stripes-config-lab/gallery.html'),
        monster3dVisualLab: path.resolve(__dirname, 'labs/standalone/monster-3d-visual-lab/index.html'),
        monster2dLab: path.resolve(__dirname, 'labs/standalone/monster-2d-lab/index.html'),
        monsterHitLab: path.resolve(__dirname, 'labs/standalone/monster-hit-feedback-lab/index.html'),
        monsterKnockbackLab: path.resolve(__dirname, 'labs/standalone/monster-knockback-lab/index.html'),
        monsterDissolveEffectLab: path.resolve(__dirname, 'labs/standalone/monster-dissolve-effect-lab/index.html'),
        monsterFormationLab: path.resolve(__dirname, 'labs/standalone/monster-formation-lab/index.html'),
        monsterBattlefieldStripeRulesLab: path.resolve(__dirname, 'labs/standalone/monster-battlefield-stripe-rules-lab/index.html'),
        monsterMovementLab: path.resolve(__dirname, 'labs/standalone/monster-movement-lab/index.html'),
        monsterAttackLab: path.resolve(__dirname, 'labs/standalone/monster-attack-lab/index.html'),
        monsterStatusParticleLab: path.resolve(__dirname, 'labs/standalone/monster-status-particle-lab/index.html'),
        cameraSceneLab: path.resolve(__dirname, 'labs/standalone/camera-scene-lab/index.html'),
        particleMotionLab: path.resolve(__dirname, 'labs/standalone/particle-motion-lab/index.html'),
        popNumberLab: path.resolve(__dirname, 'labs/standalone/pop-number-lab/index.html'),
        burstCapsuleLab: path.resolve(__dirname, 'labs/standalone/burst-capsule-lab/index.html'),
        oscilloscopeUiLab: path.resolve(__dirname, 'labs/standalone/oscilloscope-ui-lab/index.html'),
        avatarVisualLab: path.resolve(__dirname, 'labs/standalone/avatar-visual-lab/index.html'),
        specialStatusVisualLab: path.resolve(__dirname, 'labs/standalone/special-status-visual-lab/index.html'),
        modelLab: path.resolve(__dirname, 'labs/standalone/model-lab/index.html'),
        legacyLimitFunctionLab: path.resolve(__dirname, 'labs/standalone/limit-function-lab/index.html'),
        legacyLimitFunctionEditor: path.resolve(__dirname, 'labs/standalone/limit-function-lab/editor.html'),
        legacyLimitFunctionGrid: path.resolve(__dirname, 'labs/standalone/limit-function-lab/grid.html'),
        limitFunctionLab: path.resolve(__dirname, 'labs/draggable/limit-function-lab/index.html'),
        limitFunctionEditor: path.resolve(__dirname, 'labs/draggable/limit-function-lab/editor.html'),
        limitFunctionGrid: path.resolve(__dirname, 'labs/draggable/limit-function-lab/grid.html'),
        modelAssetNormalizationLab: path.resolve(__dirname, 'labs/standalone/model-asset-normalization-lab/index.html'),
        modelSceneLab: path.resolve(__dirname, 'labs/standalone/model-scene-lab/index.html'),
        animationWorkbenchLab: path.resolve(__dirname, 'labs/standalone/animation-workbench-lab/index.html'),
        modelShakeLab: path.resolve(__dirname, 'labs/standalone/model-shake-lab/index.html'),
        modelDisplayLab: path.resolve(__dirname, 'labs/standalone/model-display-lab/index.html'),
        modelSwingLab: path.resolve(__dirname, 'labs/standalone/model-swing-lab/index.html'),
        modelShootLab: path.resolve(__dirname, 'labs/standalone/model-shoot-lab/index.html'),
        bulletConfigLab: path.resolve(__dirname, 'labs/standalone/bullet-config-lab/index.html'),
        dungeonMapCanvasLab: path.resolve(__dirname, 'labs/standalone/dungeon-map-canvas-lab/index.html'),
        dialogueMapCanvasLab: path.resolve(__dirname, 'labs/standalone/dialogue-map-canvas-lab/index.html'),
        uiPreviewCanvasLab: path.resolve(__dirname, 'labs/standalone/ui-preview-canvas-lab/index.html'),
        jrpgTerminalDialogueLab: path.resolve(__dirname, 'labs/standalone/jrpg-terminal-dialogue-lab/index.html'),
        terminalLab: path.resolve(__dirname, 'labs/standalone/terminal-lab/index.html'),
        cardConsoleLab: path.resolve(__dirname, 'labs/standalone/card-console-lab/index.html'),
        combatV1Lab: path.resolve(__dirname, 'labs/standalone/combat-v1-lab/index.html'),
        sceneEnvironmentLab: path.resolve(__dirname, 'labs/standalone/scene-environment-lab/index.html'),
        dbGameSelfstatusLab: path.resolve(__dirname, 'labs/standalone/db-game-selfstatus-lab/index.html'),
        battleSkillSlotsLab: path.resolve(__dirname, 'labs/standalone/battle-skill-slots-lab/index.html'),
        targetLinkLab: path.resolve(__dirname, 'labs/standalone/target-link-lab/index.html'),
        battleLab: path.resolve(__dirname, 'labs/standalone/battle-lab/battle.html'),
        // 工具
        spriteAnchorEditor: path.resolve(__dirname, 'tools/sprite-anchor-editor/index.html'),
        spriteAnimationEditor: path.resolve(__dirname, 'tools/sprite-animation-editor/index.html'),
        particleEditor: path.resolve(__dirname, 'tools/particle-editor/index.html'),
        atlasJsonEditor: path.resolve(__dirname, 'tools/atlas-json-editor/index.html'),
        // 应用入口
        desktopPet: path.resolve(__dirname, 'apps/desktopPet/index.html'),
        mainGame: path.resolve(__dirname, 'apps/mainGame/index.html'),
      }
    }
  }

})
