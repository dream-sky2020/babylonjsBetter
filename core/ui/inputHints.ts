export type InputHintDevice = 'keyboard' | 'controller';

export type InputHintRow = Readonly<{
  id: string;
  label: string;
  device: InputHintDevice;
  keys: readonly string[];
  pressed?: readonly string[];
  keyLayout?: 'directional';
}>;

export const INPUT_HINTS_BINDING = 'input-hints.rows';
export const INPUT_HINTS_PLAIN_BINDING = 'input-hints.plain';
export const INPUT_HINTS_LABEL_ALIGNMENT_BINDING = 'input-hints.labelAlignment';
export const INPUT_HINT_LABEL_ALIGNMENTS = [
  { value: 'top', label: '靠顶部' },
  { value: 'center', label: '垂直居中' },
  { value: 'bottom', label: '靠底部' },
] as const;
export const INPUT_HINT_TILE_SIZE = 16;

const directionalKeys = [
  ['KeyW', 'KeyA', 'KeyS', 'KeyD'],
  ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'],
];

export function groupInputHintKeys(row: Pick<InputHintRow, 'keys' | 'keyLayout'>) {
  if (row.keyLayout !== 'directional') return [{ directional: false, keys: row.keys }];
  const remaining = new Set(row.keys);
  const groups = directionalKeys
    .map(pattern => ({ directional: true, keys: pattern.map(code => remaining.delete(code) ? code : null) }))
    .filter(group => group.keys.some(Boolean));
  return [...groups, ...(remaining.size ? [{ directional: false, keys: [...remaining] }] : [])];
}

// Coordinates are zero-based cells in Ansdor's original 12-column PNGs.
const letters = (row: string) => [...row].map(letter => `Key${letter}`);
const digits = [...'0123456789'].map(digit => `Digit${digit}`);
const keypad = [...'0123456789'].map(digit => `Numpad${digit}`);
const keyboardRows = [
  letters('QWERTYUIOPAS'),
  letters('DFGHJKLZXCVB'),
  ['KeyN', 'KeyM', ...digits],
  [...keypad, 'ShiftLeft', 'AltRight'],
  ['ControlRight', 'ShiftRight', 'AltLeft', 'ControlLeft', 'Escape', 'Enter', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab'],
  ['Backspace', ...Array.from({ length: 11 }, (_, index) => `F${index + 1}`)],
  ['F12'],
];
const controllerRows = [
  ['South', 'West', 'East', 'North', 'LB', 'RB', 'LT', 'RT', 'DpadUp', 'DpadDown', 'DpadLeft', 'DpadRight'],
  ['RightStick', 'LeftStick', 'Start', 'Select'],
];
const coordinates = (rows: readonly (readonly string[])[]) => new Map(
  rows.flatMap((row, y) => row.map((code, x) => [code, { x, y }] as const)),
);

export const inputHintAtlases = {
  keyboard: { path: 'icons-keyboard-16x16-1bit-ansdor.png', columns: 12, rows: 7, cells: coordinates(keyboardRows) },
  controller: { path: 'icons-controller-16x16-1bit-ansdor.png', columns: 12, rows: 6, cells: coordinates(controllerRows) },
} as const;

const controlLabels = new Map(Object.entries({
  ArrowLeft: '←', ArrowUp: '↑', ArrowRight: '→', ArrowDown: '↓',
  Escape: 'Esc', Space: '空格', Enter: 'Enter', South: 'A', East: 'B', West: 'X', North: 'Y',
  DpadUp: '十字键上', DpadDown: '十字键下', DpadLeft: '十字键左', DpadRight: '十字键右',
  LeftStick: '左摇杆按下', RightStick: '右摇杆按下', Start: '菜单', Select: '查看',
}));

export function inputHintKeyLabel(code: string): string {
  return controlLabels.get(code) ?? code.replace(/^(?:Key|Digit|Arrow)/, '');
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(key => typeof key === 'string');

export function readInputHintRows(value: unknown): InputHintRow[] {
  try {
    const rows: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(rows)) return [];
    return rows.filter((row): row is InputHintRow => !!row && typeof row.id === 'string' && typeof row.label === 'string'
      && (row.device === 'keyboard' || row.device === 'controller') && isStringArray(row.keys) && row.keys.length > 0
      && (row.pressed === undefined || isStringArray(row.pressed))
      && (row.keyLayout === undefined || row.keyLayout === 'directional'));
  } catch { return []; }
}
