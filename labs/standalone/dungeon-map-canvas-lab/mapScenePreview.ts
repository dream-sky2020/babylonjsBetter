import { TransformNode, type Scene } from '@babylonjs/core';
import {
  parseSceneEnvironmentCatalog,
  type SceneEnvironmentDeclarations,
} from '@/core/scene/sceneEnvironment.catalog';
import { parseSceneEnvironmentPresetLibrary } from '@/core/scene/sceneEnvironment.parser';
import { parseShadowQualityPresetLibrary } from '@/core/scene/shadowQualityPreset.parser';
import shadows from '../../../config/shadowQualityPresets.json';
import { resolveDungeonDocumentSceneEnvironment } from '@/core/scene/dungeonDocumentSceneEnvironment';
import { createSceneEnvironmentAsync } from '@/core/scene/createSceneEnvironment';
import { applySceneEnvironmentDisplayView } from '@/core/dungeon-view/sceneEnvironmentDisplay';
import { mapDungeonDisplayPosition, type ResolvedDungeonView } from '@/core/dungeon-view/dungeonOverheadView';
import { resolveDungeonMapTileWorldLayout } from '@/core/scene/dungeonMapSceneLayout';
import { readDungeonEntityVisuals } from '@/core/dungeon-visual-object/dungeonVisualDocument';
import { createVisualObjects } from '@/core/visual-object/createVisualObjects';
import type { DungeonMapDocumentV2 } from '@/core/map';
import { getDungeonMovementDirectionYaw } from '@/core/dungeon-movement/dungeonMovement.direction';
import type { ISpatialBodyComponent } from '@/core/entity/components/spatial-body.component';

const shadowQualityPresets = parseShadowQualityPresetLibrary(shadows);
type Visual = Awaited<ReturnType<typeof createVisualObjects>>;

// Keep unrelated model showcases out of the map preview's download and parse cost.
const bundled = import.meta.glob('../../../config/sceneEnvironmentPresets/*.json', { import: 'default' });
async function loadMapPresets(doc: DungeonMapDocumentV2, signal: AbortSignal) {
  async function read(file: string) {
    signal.throwIfAborted();
    if (import.meta.env.DEV) {
      const response = await fetch('/config/sceneEnvironmentPresets/' + file, { cache: 'no-store', signal });
      if (!response.ok) throw Error('无法加载场景文件 ' + file + ' · HTTP ' + response.status);
      return response.json();
    }
    const loader = bundled['../../../config/sceneEnvironmentPresets/' + file];
    if (!loader) throw Error('缺少场景文件 ' + file);
    return loader();
  }
  const catalog = parseSceneEnvironmentCatalog(await read('index.json'));
  const declarations: SceneEnvironmentDeclarations = Object.create(null);
  for (const component of doc.components['scene-environment'] ?? []) {
    if (component.enabled === false) continue;
    let key = String(component.presetKey ?? '').trim();
    while (key && !Object.hasOwn(declarations, key)) {
      if (!Object.hasOwn(catalog.presets, key)) throw Error('场景目录缺少预设 ' + key);
      const raw = await read(catalog.presets[key]);
      declarations[key] = raw;
      key = typeof raw?.extendsPresetKey === 'string' ? raw.extendsPresetKey.trim() : '';
    }
  }
  return parseSceneEnvironmentPresetLibrary(declarations);
}

// One load per environment. Moving an entity or changing projection only updates its anchor.
export async function loadPreview(scene: Scene, doc: DungeonMapDocumentV2, signal: AbortSignal) {
  const presets = await loadMapPresets(doc, signal);
  signal.throwIfAborted();
  const { preset } = resolveDungeonDocumentSceneEnvironment(doc, presets);
  const environment = await createSceneEnvironmentAsync(scene, preset, { shadowQualityPresets, signal });
  if (signal.aborted) {
    environment.dispose();
    signal.throwIfAborted();
  }
  const group = new TransformNode('preview-entities', scene);
  const entries = new Map<string, { key: string; anchor: TransformNode; visual: Visual }>();
  const visibleMeshes = environment.root.getChildMeshes().map((mesh) => ({ mesh, visibility: mesh.visibility }));
  let environmentShown = true;
  let current: ResolvedDungeonView | null | undefined;
  const remove = (id: string) => {
    const entry = entries.get(id);
    if (!entry) return;
    entries.delete(id);
    entry.visual.dispose();
    entry.anchor.dispose();
  };
  signal.addEventListener(
    'abort',
    () => {
      for (const id of entries.keys()) remove(id);
      group.dispose();
      environment.dispose();
    },
    { once: true },
  );
  return async (document: DungeonMapDocumentV2, view: ResolvedDungeonView | null, update: AbortSignal) => {
    const { component } = resolveDungeonDocumentSceneEnvironment(document, presets);
    if (current !== view) {
      applySceneEnvironmentDisplayView(environment, preset, view);
      current = view;
    }
    const { definitions, errors } = readDungeonEntityVisuals(document);
    const bodies = new Map(
      document.components['spatial-body']?.map((c) => [c.entityId, c as unknown as ISpatialBodyComponent]),
    );
    for (const id of entries.keys()) if (!definitions.has(id)) remove(id);
    for (const [id, def] of definitions) {
      update.throwIfAborted();
      const key = JSON.stringify([def.objects, def.states]);
      let entry = entries.get(id);
      if (entry?.key !== key) {
        remove(id);
        const anchor = new TransformNode('visual-entity:' + id, scene);
        anchor.parent = group;
        anchor.setEnabled(false);
        try {
          const visual = await createVisualObjects(scene, anchor, def.objects, {
            signal: update,
            shadowQualityPresets,
            shadowGenerators: environment.shadowGenerators,
          });
          if (update.aborted) {
            visual.dispose();
            update.throwIfAborted();
          }
          entry = { key, anchor, visual };
          entries.set(id, entry);
          const initial = def.states?.states.find((s) => s.id === def.states?.initialState);
          if (initial)
            for (const [object, enabled] of Object.entries(initial.enabled)) visual.setEnabled(object, enabled);
        } catch (e) {
          remove(id);
          anchor.dispose();
          update.throwIfAborted();
          errors.push(id + ' · ' + String(e));
          continue;
        }
      }
      const { anchor } = entry;
      const tile = resolveDungeonMapTileWorldLayout(
        component,
        document.grid.width,
        document.grid.height,
        def.tileX,
        def.tileY,
      );
      const { compensation, followFacing } = def.display;
      anchor.position.set(
        ...mapDungeonDisplayPosition(compensation === 'none' ? null : view, [
          tile.center[0],
          tile.center[1] + tile.size[1] / 2,
          tile.center[2],
        ]),
      );
      anchor.scaling.set(
        compensation === 'grid' ? (view?.scaleX ?? 1) : 1,
        1,
        compensation === 'grid' ? (view?.scaleZ ?? 1) : 1,
      );
      const body = bodies.get(id);
      anchor.rotation.y =
        body?.initialFacing && followFacing !== false ? getDungeonMovementDirectionYaw(body.initialFacing) : 0;
      anchor.setEnabled(body?.activeByDefault !== false && body?.enabled !== false);
    }
    return {
      message: errors.join(' · '),
      visibility: (environmentVisible: boolean, entityVisible: boolean) => {
        group.setEnabled(entityVisible);
        // Keep light sources enabled while inspecting entities in isolation.
        if (environmentVisible !== environmentShown) {
          environmentShown = environmentVisible;
          for (const { mesh, visibility } of visibleMeshes) mesh.visibility = environmentVisible ? visibility : 0;
        }
      },
    };
  };
}
