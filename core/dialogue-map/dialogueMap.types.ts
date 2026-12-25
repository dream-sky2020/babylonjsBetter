import type { SharedVariableAction, SharedVariableType, SharedVariableValue } from '../entity/components/shared-variable.component.ts';
export const DIALOGUE_MAP_GRID_SIZE = 24;
export type DialogueNodeShape = 'rectangle' | 'rounded' | 'diamond' | 'hexagon' | 'pill' | 'document';
export type DialogueNodeKind = 'condition' | 'choice' | 'event' | 'action' | 'calculate' | 'data';
export const DIALOGUE_DATA_RENDER_MODES = { text: '纯文本', json: 'JSON 数据', toml: 'TOML 数据' } as const;
export type DialogueDataRenderMode = keyof typeof DIALOGUE_DATA_RENDER_MODES;
export type DialogueDataField = { path: string; label?: string } & (
  | { format: 'value' }
  | { format: 'ratio'; maxPath?: string }
  | { format: 'range'; minPath?: string; maxPath?: string }
  | { format: 'list'; itemPaths: string[] }
);
export const DIALOGUE_DATA_LAYOUTS = { fixed: '固定宽度', compact: '紧凑单列', columns: '双列' } as const;
export type DialogueDataLayout = keyof typeof DIALOGUE_DATA_LAYOUTS;
export type DialogueDataFieldDisplay = { mode: 'all' | 'selected'; fields: DialogueDataField[]; layout?: DialogueDataLayout };
export const isDialogueDataRenderMode = (value: unknown): value is DialogueDataRenderMode =>
  typeof value === 'string' && Object.hasOwn(DIALOGUE_DATA_RENDER_MODES, value);

/** Missing flags retain the original editor spacing. */
export const DIALOGUE_NODE_WHITESPACE_DEFAULTS = Object.freeze({
  header: true, content: true, outputs: true, top: true, height: true,
});
export type DialogueNodeWhitespace = Record<keyof typeof DIALOGUE_NODE_WHITESPACE_DEFAULTS, boolean>;

export type DialogueNodeDisplay = {
  whitespace?: Partial<DialogueNodeWhitespace>;
  shape: DialogueNodeShape;
  colorToken: string;
  widthUnits: number;
  heightUnits: number;
  headerColorToken?: string;
  icon?: string;
  collapsed?: boolean;
  showSpeakerList?: boolean;
  showPreviewText?: boolean;
  dataMaxLines?: number;
  dataLayout?: DialogueDataLayout;
};

export type DialoguePortraitCrop = { x: number; y: number; width: number; height: number };
export type DialoguePortrait = { src: string; crop?: DialoguePortraitCrop; side?: 'left' | 'right' };
export type DialogueActorAnchor =
  | { kind: 'interaction-target' | 'player' }
  | { kind: 'entity'; entityId: string };
export type DialoguePresentation =
  | { kind: 'bottom' | 'top' | 'centered' }
  | { kind: 'actor-bubble'; anchor: DialogueActorAnchor };
export type DialogueCharacterArt = {
  layout?: import('../dialogue-visuals/layout.ts').Layout;
  variants?: import('../dialogue-visuals/layout.ts').Variants|null;
  src: string;
  crop?: DialoguePortraitCrop | null;
  position: { x: number; y: number };
  scale: number;
  opacity?: number;
  zIndex: number;
};
export type DialogueIllustration = { src: string; fit?: 'cover' | 'contain'; position?: {x:number; y:number}; scale?: number; opacity?: number };
export type DialogueVisualTransition = { kind: 'fade' | 'move'; durationMs: number };
export type DialogueVisuals = {
  stage?: import('../dialogue-visuals/layout.ts').Stage|null;
  characters?: Record<string, Partial<DialogueCharacterArt> | null> | null;
  illustration?: DialogueIllustration | null;
  transition?: DialogueVisualTransition;
};
export type DialogueEditorLine = { id: string; label: string; text: string; portrait?: DialoguePortrait; presentation?: DialoguePresentation; visuals?: DialogueVisuals };
export type DialogueInputPort = { id: string; label?: string };
export type DialogueScalar = string | number | boolean | null;
export const MAX_DIALOGUE_DATA_INPUT_LENGTH = 32768;
export type DialogueInputBinding = {
  local?: true; source: 'input'; defaultValue?: SharedVariableValue; random?: string;
  format?: 'json' | 'toml';
} & ({ kind: 'value'; valueType: SharedVariableType | 'number' } | { kind: 'shared-variable'; valueType: SharedVariableType });
export type DialogueTextBinding = { source?: undefined; key: string; path: string[] } | DialogueInputBinding;
export type DialogueTextBindings = Record<string, DialogueTextBinding>;
export type DialogueValue =
  | { type: 'expression'; source: string }
  | { type: 'literal'; value: DialogueScalar }
  | { type: 'memory'; key: string; path: string[] };
export type DialogueComparison = { type: 'compare'; left: DialogueValue; operator: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte'; right: DialogueValue };
export type DialogueCondition = DialogueComparison | { type: 'all' | 'any'; conditions: DialogueComparison[] };
export type DialogueEffect = { type: 'event'; eventType: string; version: number; payload?: Record<string, DialogueValue>; correlationId?: string };
export type DialogueEventFilter = { field: string; operator: DialogueComparison['operator']; value: DialogueValue };
export type DialogueEventWait = {
  filters: DialogueEventFilter[];
  sourceModuleId?: string;
  correlationId?: string;
  timeoutMs?: number;
  allowMovement?: boolean;
};
export type ConcreteDialogueMapAction = Exclude<ExecutableInteractionAction, { type: 'dialogue' }>;
export type DialogueSharedVariableInputAction = Omit<SharedVariableAction, 'type' | 'variableId'> & {
  type: 'shared-variable-input'; input: string;
};
export type DialogueTomlInputAddAction = { type: 'toml-input-add'; input: string; path: string; amount: number };
export type DialogueMapAction = (ConcreteDialogueMapAction | DialogueSharedVariableInputAction | DialogueTomlInputAddAction) & { parameterScript?: string };
export type DialogueMemoryCatalogEntry = {
  key: string; label: string;
  fields: Array<{ path: string[]; label: string; valueType: 'number' | 'string' | 'boolean' | 'null'; nullable?: boolean }>;
};
export type DialogueEventCatalogEntry = {
  eventType: string; version: number; label: string;
  publish?: boolean;
  fields: Array<{ name: string; valueType: 'number' | 'string' | 'boolean' | 'null' | 'scalar'; nullable?: boolean; required?: boolean }>;
};
export type DialogueRuleCatalog = { memories: readonly DialogueMemoryCatalogEntry[]; events: readonly DialogueEventCatalogEntry[] };
export type DialogueOutputPort = {
  id: string;
  label?: string;
  branch: 'next' | 'true' | 'false' | 'choice' | 'timeout';
};

type DialogueNodeBase = {
  id: string;
  title: string;
  position: { x: number; y: number };
  display: DialogueNodeDisplay;
  lines: Map<string, DialogueEditorLine>;
  lineOrder: string[];
  inputs: Map<string, DialogueInputPort>;
  inputOrder: string[];
  outputs: Map<string, DialogueOutputPort>;
  outputOrder: string[];
  tags?: string[];
};
export type DialogueEditorNode = DialogueNodeBase & (
  | { kind: 'condition'; formula?: string; condition?: DialogueCondition }
  | { kind: 'choice' }
  | { kind: 'event'; mode: 'send'; events: DialogueEffect[] }
  | { kind: 'event'; mode: 'wait'; events: DialogueEffect[]; wait: DialogueEventWait }
  | { kind: 'calculate'; script: string }
  | { kind: 'action'; action?: DialogueMapAction }
  | { kind: 'data'; text: string; renderMode?: DialogueDataRenderMode; displayTemplate?: string }
);

export type DialogueEditorEndpoint = { nodeId: string; portId: string };
export type DialogueEditorEdge = { id: string; from: DialogueEditorEndpoint; to: DialogueEditorEndpoint; label?: string };
export type DialogueEditorGraph = { nodes: Map<string, DialogueEditorNode>; edges: Map<string, DialogueEditorEdge> };
export type DialogueEditorDocument = { schemaVersion: 6; presetKey: string; name: string; category?: string; tags?: string[]; description?: string; textVariables?: DialogueTextBindings; textVariablesSource?: string; graph: DialogueEditorGraph };
export type DialogueEditorDocumentLibrary = Record<string, DialogueEditorDocument>;
export type DialogueEditorWorkspaceState = { previewEntryByPreset: Record<string, string | undefined> };

export type DialogueEditorSelection =
  | { kind: 'node'; nodeId: string }
  | { kind: 'spacing'; nodeId: string }
  | { kind: 'event'; nodeId: string; eventIndex?: number }
  | { kind: 'event-mode'; nodeId: string }
  | { kind: 'action'; nodeId: string }
  | { kind: 'condition-mode'; nodeId: string }
  | { kind: 'condition'; nodeId: string; conditionIndex: number }
  | { kind: 'line'; nodeId: string; lineId: string }
  | { kind: 'input'; nodeId: string; portId: string }
  | { kind: 'output'; nodeId: string; portId: string }
  | { kind: 'edge'; edgeId: string };

export type DialogueEditorSelectionTarget =
  | { kind: 'node'; node: DialogueEditorNode }
  | { kind: 'spacing'; node: DialogueEditorNode }
  | { kind: 'event'; node: DialogueEditorNode; eventIndex: number }
  | { kind: 'event-mode'; node: DialogueEditorNode }
  | { kind: 'action'; node: DialogueEditorNode }
  | { kind: 'condition-mode'; node: DialogueEditorNode }
  | { kind: 'condition'; node: DialogueEditorNode; conditionIndex: number }
  | { kind: 'line'; node: DialogueEditorNode; line: DialogueEditorLine }
  | { kind: 'input'; node: DialogueEditorNode; port: DialogueInputPort }
  | { kind: 'output'; node: DialogueEditorNode; port: DialogueOutputPort }
  | { kind: 'edge'; edge: DialogueEditorEdge };

export type DialogueMapValidationIssue = {
  code: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
  nodeId?: string;
  lineId?: string;
  edgeId?: string;
  portId?: string;
};

export type DialogueMapPresetCatalogEntry = { presetKey: string; name: string; file: string };
export type DialogueMapPresetCatalog = { version: 1; presets: Record<string, DialogueMapPresetCatalogEntry> };

type StoredNode<T> = T extends { kind: 'data' } ? Omit<T, 'lines' | 'lineOrder' | 'inputs' | 'inputOrder' | 'outputs' | 'outputOrder'>
  : T extends DialogueEditorNode ? Omit<T, 'lines' | 'inputs' | 'outputs'> & {
  lines: Record<string, DialogueEditorLine>;
  inputs: Record<string, DialogueInputPort>;
  outputs: Record<string, DialogueOutputPort>;
} : never;
export type StoredDialogueEditorNode = StoredNode<DialogueEditorNode>;
export type StoredDialogueEditorDocument = Omit<DialogueEditorDocument, 'graph' | 'textVariables' | 'textVariablesSource'> & {
  textVariables: string;
  graph: { nodes: Record<string, StoredDialogueEditorNode>; edges: Record<string, DialogueEditorEdge> };
};
export type StoredDialogueEditorDocumentLibrary = Record<string, StoredDialogueEditorDocument>;

import type { ExecutableInteractionAction } from '../entity/components/event.component.ts';

