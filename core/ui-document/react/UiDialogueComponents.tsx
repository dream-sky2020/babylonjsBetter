import type { CSSProperties } from 'react';
import type { UiReactComponentProps } from '../uiDocument.types';

export function UiDialogueComponent({ node, runtime }: UiReactComponentProps) {
  const p = node.props;
  const content = String(runtime.resolveBinding(node.bindings?.text?.source ?? '', node.bindings?.text?.fallback ?? p.content) ?? '');
  const style: CSSProperties = {
    boxSizing: 'border-box', position: 'relative', width: '100%', height: '100%', overflow: 'hidden',
    background: String(p.fill), color: String(p.textColor), border: `${p.strokeWidth}px solid ${p.stroke}`,
    borderRadius: Number(p.cornerRadius), font: `500 ${p.fontSize}px "Microsoft YaHei",sans-serif`,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  };
  if (node.type === 'portrait') return <div data-ui-part="root" style={{ ...style, background: `linear-gradient(${p.accent}, ${p.fill} 70%, #0b1020)` }}>
    <div data-ui-part="head" aria-hidden="true" style={{ position: 'absolute', top: '12%', left: '31%', width: '38%', aspectRatio: '1', borderRadius: '50%', background: '#ffffff1f' }} />
    <div data-ui-part="body" aria-hidden="true" style={{ position: 'absolute', top: '49%', left: '16%', width: '68%', height: '25%', borderRadius: '50% 50% 0 0', background: '#ffffff1f' }} />
    <span data-ui-part="initials" style={{ position: 'absolute', top: '40%', transform: 'translateY(-50%)', fontFamily: 'ui-serif, serif', fontWeight: 700 }}>{content || '角'}</span>
  </div>;
  if (node.type === 'dialogue-box') return <div data-ui-part="root" style={{ ...style, display: 'block', padding: '30px 30px 30px 54px' }}>
    <div data-ui-part="accent" aria-hidden="true" style={{ position: 'absolute', left: 25, top: 30, bottom: 30, width: 5, background: String(p.accent) }} />
    <div data-ui-part="content" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.5, height: '100%',
      display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div data-ui-part="text" style={{ minHeight: 0, overflow: 'hidden', marginTop: p.verticalAlign === 'bottom' ? 'auto' : 0 }}>{content}</div>
    </div>
  </div>;
  if (node.type === 'icon') return <div data-ui-part="root" style={style}>
    {p.icon === 'continue' ? <svg data-ui-part="continue-icon" viewBox="0 0 48 48" width="100%" height="100%" aria-label="继续"><path data-ui-part="arrow" d="m18 14 14 10-14 10" fill="none" stroke={String(p.accent)} strokeWidth={Math.max(2, Number(p.strokeWidth))} /></svg>
      : p.icon === 'voice' ? <svg data-ui-part="audio-icon" viewBox="0 0 48 48" width="100%" height="100%" aria-label="语音"><path data-ui-part="speaker" d="M12 19h6l8-8v26l-8-8h-6Z" fill={String(p.accent)} /><path data-ui-part="sound-wave" d="M31 15q10 9 0 18" fill="none" stroke={String(p.accent)} strokeWidth="2" /></svg>
        : <span data-ui-part="symbol" style={{ color: String(p.accent), fontWeight: 700 }}>{content || String(p.icon ?? '').toUpperCase()}</span>}
  </div>;
  if (node.type === 'nameplate') {
    if (p.hideWhenEmpty === true && !content.trim()) return null;
    if (p.singleLine === true) return <div data-ui-part="root" style={{ ...style, fontWeight: 700 }}>
      <span data-ui-part="text" title={content || node.name} style={{ boxSizing: 'border-box', maxWidth: '100%',
        paddingInline: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{content || node.name}</span>
    </div>;
  }
  return <div data-ui-part="root" style={{ ...style, fontWeight: node.type === 'nameplate' ? 700 : 500, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{content || node.name}</div>;
}

export function UiGroupComponent() { return null; }
