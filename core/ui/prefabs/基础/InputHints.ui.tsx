import { useEffect, useState, type CSSProperties } from 'react';
import { resolvePublicResourceUrl } from '../../../resources/appAssetUrl';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { resolveUiTextureScale } from '../../../ui-document/uiDocument.presentation';
import {
  groupInputHintKeys, INPUT_HINTS_BINDING, INPUT_HINTS_LABEL_ALIGNMENT_BINDING, INPUT_HINTS_PLAIN_BINDING,
  INPUT_HINT_LABEL_ALIGNMENTS, INPUT_HINT_TILE_SIZE,
  inputHintAtlases, inputHintKeyLabel, readInputHintRows, type InputHintDevice,
} from '../../inputHints';
import type { UiPrefabMetadata } from '../metadata';

const appearance = { fill: '#151d25', stroke: '#526474', textColor: '#edf3f8', accent: '#f3cb61', fontSize: 22, iconSize: 32, plain: false };
const labelAlignmentStyles = { top: 'flex-start', center: 'center', bottom: 'flex-end' } as const;
const atlasUrls = {
  keyboard: resolvePublicResourceUrl(inputHintAtlases.keyboard.path),
  controller: resolvePublicResourceUrl(inputHintAtlases.controller.path),
};

export default function InputHints({ node, runtime }: UiReactComponentProps) {
  const binding = node.bindings?.rows;
  const rows = readInputHintRows(runtime.resolveBinding(binding?.source ?? INPUT_HINTS_BINDING, binding?.fallback ?? node.props.rows));
  const [loaded, setLoaded] = useState<ReadonlySet<InputHintDevice>>(() => new Set());
  useEffect(() => {
    const images = (['keyboard', 'controller'] as const).map(device => {
      const img = new Image();
      const atlas = inputHintAtlases[device];
      img.onload = () => {
        if (img.naturalWidth === atlas.columns * INPUT_HINT_TILE_SIZE && img.naturalHeight === atlas.rows * INPUT_HINT_TILE_SIZE) {
          setLoaded(previous => new Set([...previous, device]));
        }
      };
      img.src = atlasUrls[device];
      return img;
    });
    return () => { images.forEach(img => { img.onload = null; }); };
  }, []);

  if (!rows.length) return null;
  const p = node.props;
  const plainBinding = node.bindings?.plain;
  const plainValue = runtime.resolveBinding(plainBinding?.source ?? INPUT_HINTS_PLAIN_BINDING, plainBinding?.fallback ?? p.plain);
  const plain = plainValue === true || plainValue === 1;
  const labelBinding = node.bindings?.labelAlignment;
  const labelAlignment = runtime.resolveBinding(labelBinding?.source ?? INPUT_HINTS_LABEL_ALIGNMENT_BINDING,
    labelBinding?.fallback ?? p.labelAlignment);
  const labelAlignSelf = labelAlignment === 'top' || labelAlignment === 'bottom'
    ? labelAlignmentStyles[labelAlignment] : labelAlignmentStyles.center;
  const iconSize = INPUT_HINT_TILE_SIZE * resolveUiTextureScale(Number(p.iconSize) / INPUT_HINT_TILE_SIZE, runtime.pixelRatio);
  const groupStyle: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', padding: plain ? '5px 11px' : '4px 10px',
    color: String(p.textColor), backgroundColor: plain ? 'transparent' : String(p.fill),
    border: plain ? 'none' : `1px solid ${p.stroke}`, borderRadius: 6,
  };
  return <div data-ui-part="root" role="group" aria-label="操作提示" style={{
    display: 'flex', alignItems: 'flex-end', alignContent: 'flex-end', height: '100%', flexWrap: 'wrap', gap: 8, fontSize: Number(p.fontSize),
    fontWeight: 600, lineHeight: 1.15, pointerEvents: 'none',
  }}>
    {rows.map(row => {
      const atlas = inputHintAtlases[row.device];
      return <div data-ui-part="hint" data-ui-key={row.id} key={row.id} style={groupStyle}>
        <span data-ui-part="keys" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          {groupInputHintKeys(row).map(({ directional, keys }, groupIndex) => (
            <span data-ui-part="key-group" data-ui-key={groupIndex} key={groupIndex} style={directional
              ? { display: 'inline-grid', gridTemplateColumns: `repeat(3, ${iconSize}px)`, gridTemplateRows: `repeat(2, ${iconSize}px)`, gap: 2 }
              : { display: 'inline-flex', gap: 2, alignItems: 'center' }}>
              {keys.map((code, index) => {
                if (!code) return null;
                const cell = atlas.cells.get(code);
                const label = inputHintKeyLabel(code);
                const active = row.pressed?.includes(code) === true;
                const style: CSSProperties = { minWidth: iconSize, height: iconSize, borderRadius: 3,
                  gridColumn: directional ? (index === 0 ? 2 : index) : undefined,
                  gridRow: directional ? (index === 0 ? 1 : 2) : undefined,
                  outline: !plain && active ? `2px solid ${p.accent}` : undefined,
                  opacity: plain && active ? 0.65 : undefined,
                };
                return cell && loaded.has(row.device)
                  ? <span data-ui-part="key" data-ui-key={code} key={code} role="img" aria-label={label} title={label} data-input-glyph={code}
                      style={{ ...style, display: 'block', width: iconSize, imageRendering: 'pixelated',
                        backgroundImage: `url("${atlasUrls[row.device]}")`, backgroundRepeat: 'no-repeat',
                        backgroundSize: `${atlas.columns * iconSize}px ${atlas.rows * iconSize}px`,
                        backgroundPosition: `${-cell.x * iconSize}px ${-cell.y * iconSize}px` }} />
                  : <kbd data-ui-part="key" data-ui-key={code} key={code} title={label} style={{ ...style, boxSizing: 'border-box', display: 'inline-grid',
                      placeItems: 'center', padding: '0 5px', border: plain ? 'none' : `1px solid ${p.stroke}` }}>{label}</kbd>;
              })}
            </span>
          ))}
        </span>
        <span data-ui-part="label" style={{ display: 'inline-flex', alignSelf: labelAlignSelf, alignItems: 'center', minHeight: iconSize }}>{row.label}</span>
      </div>;
    })}
  </div>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui: UiPrefabMetadata = {
  type: 'input-hints', version: 1, category: '基础', label: '操作提示',
  defaultSize: { width: 1200, height: 80 },
  createDefaultProps: () => ({ ...appearance, labelAlignment: 'center', rows: '[]' }),
  normalizeProps(raw) {
    const p = (raw ?? {}) as Record<string, unknown>;
    return {
      ...Object.fromEntries((['fill', 'stroke', 'textColor', 'accent'] as const).map(key =>
        [key, typeof p[key] === 'string' && /^#[a-f\d]{6}$/i.test(p[key]) ? p[key] : appearance[key]])),
      fontSize: typeof p.fontSize === 'number' && Number.isFinite(p.fontSize) ? Math.min(40, Math.max(12, p.fontSize)) : appearance.fontSize,
      iconSize: typeof p.iconSize === 'number' && Number.isFinite(p.iconSize) ? Math.min(64, Math.max(16, p.iconSize)) : appearance.iconSize,
      plain: p.plain === true,
      labelAlignment: p.labelAlignment === 'top' || p.labelAlignment === 'bottom' ? p.labelAlignment : 'center',
      rows: typeof p.rows === 'string' ? p.rows : '[]',
    };
  },
  fields: [
    { path: 'plain', label: '仅显示文字和图标', control: 'checkbox' },
    { path: 'labelAlignment', label: '文字垂直对齐', control: 'select', options: [...INPUT_HINT_LABEL_ALIGNMENTS] },
    { path: 'fill', label: '底色', control: 'color' },
    { path: 'stroke', label: '边框', control: 'color' },
    { path: 'textColor', label: '文字颜色', control: 'color' },
    { path: 'accent', label: '按下高亮', control: 'color' },
    { path: 'fontSize', label: '字号', control: 'number', min: 12, max: 40 },
    { path: 'iconSize', label: '图标尺寸', control: 'number', min: 16, max: 64 },
  ],
  bindableFields: [
    { key: 'rows', label: '操作提示（JSON）', propertyPath: 'rows', valueType: 'string' },
    { key: 'plain', label: '仅显示文字和图标（0 / 1）', propertyPath: 'plain', valueType: 'number' },
    { key: 'labelAlignment', label: '文字垂直对齐', propertyPath: 'labelAlignment', valueType: 'string' },
  ],
};
