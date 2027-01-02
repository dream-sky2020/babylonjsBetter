import { useEffect, useState } from 'react';
import { buildPushPreview } from '@/core/dungeon-actions/pushPlan';
import {
  pushPresets,
  pushModes,
  responseModes,
  pushCurves,
  parameterKeys,
  resolveParameters,
  motionNumbers,
  motionFlags,
  validateMotion,
  type PushMotion,
  type PushMode,
} from '@/core/dungeon-actions/pushMotion';
import './push-motion.css';

type Values = Record<string, unknown>;
type Numeric = keyof typeof motionNumbers;
type Flag = keyof typeof motionFlags;

function Preview({ plan }: { plan: ReturnType<typeof buildPushPreview> }) {
  const [time, setTime] = useState(0),
    [playing, play] = useState(false),
    [rate, setRate] = useState(1);
  const duration = plan.duration;
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now(),
      frame = 0;
    function tick(now: number) {
      const dt = Math.max(0, now - previous) * 0.001 * rate;
      previous = now;
      setTime((old) => Math.min(duration, old + dt));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, rate, duration]);
  useEffect(() => {
    if (time >= duration) play(false);
  }, [time, duration]);
  const state = plan.sample(time);
  const width = 300,
    cell = width / Math.min(plan.cells, 6),
    scroll = Math.max(0, state.target + 1 - width / cell);
  const x = (n: number) => (n - scroll + 0.5) * cell;
  const scale = Math.min(1, cell / 64);
  return (
    <div className="pm-preview">
      <div className="pm-line">
        <strong>运动预览</strong>
        <span>
          {state.phase} · {time.toFixed(2)} / {duration.toFixed(2)} s
        </span>
      </div>
      <svg
        viewBox="0 0 300 78"
        role="img"
        aria-label={
          '推动者位移 ' + state.actor.toFixed(2) + ' 格，目标位移 ' + (state.target - 1).toFixed(2) + ' 格'
        }
      >
        <rect width="300" height="78" fill="#14181e" />
        {Array.from({ length: plan.cells }, (_, i) => (
          <g key={i}>
            <path d={'M' + (x(i) - cell / 2) + ' 0v78'} stroke="#303942" />
            <text x={x(i)} y="72" fill="#91a1ae" textAnchor="middle" fontSize="10">
              {i}
            </text>
          </g>
        ))}
        <path d="M0 56H300" stroke="#52606d" />
        <g transform={'translate(' + x(state.actor) + ' 56) scale(' + scale + ')'} fill="#53caf6">
          <path d="M-10 -35h18v4h5v14H8v4h5v8H7v5H0v-7H-5v7h-8v-6h3v-6h-4v-18h4z" />
          <rect x="5" y="-28" width="4" height="5" fill="#132231" />
          <path d="M7 -16h10v5H7z" />
        </g>
        <g transform={'translate(' + x(state.target) + ' 56) scale(' + scale + ')'}>
          <rect x="-18" y="-36" width="36" height="36" rx="2" fill="#ed994b" />
          <path d="M-13 -31H13V-5H-13ZM-13 -31L13 -5M13 -31L-13 -5" fill="none" stroke="#8c4e22" strokeWidth="3" />
        </g>
      </svg>
      <input
        aria-label="预览进度"
        type="range"
        min="0"
        max={duration}
        step="any"
        value={time}
        onChange={(e) => {
          play(false);
          setTime(e.target.valueAsNumber);
        }}
      />
      <div className="pm-actions">
        <button
          type="button"
          onClick={() => {
            if (time >= duration) setTime(0);
            play(!playing);
          }}
        >
          {playing ? '暂停' : time >= duration ? '重播' : '播放'}
        </button>
        <button
          type="button"
          onClick={() => {
            play(false);
            setTime(0);
          }}
        >
          回到起点
        </button>
        <select aria-label="预览倍速" value={rate} onChange={(e) => setRate(+e.target.value)}>
          {[0.25, 0.5, 1, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function NumberBox({
  name,
  value,
  update,
  placeholder,
}: {
  name: Numeric;
  value: unknown;
  update: (next?: number) => void;
  placeholder: string;
}) {
  const spec = motionNumbers[name];
  const [draft, setDraft] = useState<string>();
  return (
    <label>
      <span>{spec.label}</span>
      <input
        type="number"
        step={spec.step}
        min={spec.min}
        max={spec.max}
        placeholder={placeholder}
        value={draft ?? (typeof value === 'number' ? value : '')}
        onChange={(e) => {
          const s = e.target.value,
            v = e.target.valueAsNumber;
          setDraft(s);
          if (!s) update();
          else if (v >= spec.min && v <= spec.max && (name !== 'pushSlideTiles' || Number.isInteger(v))) update(v);
        }}
        onBlur={() => setDraft(undefined)}
      />
    </label>
  );
}

export function PushMotionEditor({
  value,
  change,
  agent,
  service = false,
}: {
  value: Values;
  change: (next: Values) => void;
  agent: boolean;
  service?: boolean;
}) {
  const [role, setRole] = useState<'pushMode' | 'receivedPushMode'>(
    agent && value.receivedPushMode && value.receivedPushMode !== 'inherit' ? 'receivedPushMode' : 'pushMode',
  );
  const [two, setTwo] = useState(false);
  const p = value as PushMotion;
  const selected = agent ? role : 'pushMode';
  const inherited = selected === 'receivedPushMode' && (!p.receivedPushMode || p.receivedPushMode === 'inherit');
  const mode = (inherited ? p.pushMode : p[selected]) ?? 'step';
  const preset = Object.hasOwn(pushModes, mode) ? (mode as PushMode) : 'step';
  const errors = validateMotion(p);
  const config = resolveParameters(preset, p);
  const modified = parameterKeys.some((k) => value[k] !== undefined);
  const repeat = two && config.pushFollow && !config.pushGlide;
  const update = (key: string, v: unknown) => {
    const next = { ...value };
    if (v === undefined || v === '') delete next[key];
    else next[key] = v;
    change(next);
  };
  const reset = () => {
    const next = { ...value };
    for (const k of parameterKeys) delete next[k];
    change(next);
  };
  function picker(key: 'pushMode' | 'receivedPushMode') {
    const receiving = key === 'receivedPushMode';
    return (
      <label>
        <span>{receiving ? '被推动预设' : '发起推动预设'}</span>
        <select
          value={String(value[key] ?? (service ? '' : receiving ? 'inherit' : 'step'))}
          onChange={(e) => {
            setRole(key);
            update(key, e.target.value);
          }}
        >
          {service && <option value="">保持原值</option>}
          {Object.entries(receiving ? responseModes : pushModes).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const num = (key: Numeric) => (
    <NumberBox
      key={key}
      name={key}
      value={value[key]}
      update={(v) => update(key, v)}
      placeholder={String(config[key])}
    />
  );
  function flag(key: Flag) {
    return (
      <label>
        <span>{motionFlags[key]}</span>
        <select
          value={String(value[key] ?? '')}
          onChange={(e) => update(key, e.target.value === '' ? undefined : e.target.value === 'true')}
        >
          <option value="">{service ? '保持原值' : '预设 · ' + (config[key] ? '是' : '否')}</option>
          <option value="true">是</option>
          <option value="false">否</option>
        </select>
      </label>
    );
  }
  return (
    <details className="pm-editor">
      <summary>
        推动运动 · {pushModes[preset]}
        {modified ? ' · 已调整' : ''}
      </summary>
      <div className="pm-body">
        {picker('pushMode')}
        {agent && picker('receivedPushMode')}
        <div className="pm-line">
          {agent ? (
            <select
              aria-label="预览角色"
              value={selected}
              onChange={(e) => setRole(e.target.value as typeof role)}
            >
              <option value="pushMode">预览发起推动</option>
              <option value="receivedPushMode">预览被推动</option>
            </select>
          ) : (
            <span>玩家发起</span>
          )}
          <button type="button" disabled={!modified} onClick={reset}>
            {service ? '清除参数覆盖' : '恢复预设值'}
          </button>
        </div>
        {service && (
          <button
            type="button"
            disabled={!value[selected] || inherited}
            onClick={() => change({ ...value, ...pushPresets[preset] })}
          >
            填入当前预设的全部参数
          </button>
        )}
        {errors.length ? (
          <small role="alert">{errors.join(' ')}</small>
        ) : (
          <Preview
            key={JSON.stringify([config, repeat])}
            plan={buildPushPreview(config, 0.6, undefined, repeat ? 2 : 1)}
          />
        )}
        <div className="pm-line">
          <small>空场 · 0.6 秒/格 · 间隙 0.45 格</small>
          <button
            type="button"
            aria-pressed={repeat}
            disabled={!config.pushFollow || config.pushGlide}
            onClick={() => setTwo(!two)}
          >
            {repeat ? '连推两格' : '单次推动'}
          </button>
        </div>
        <small>
          {inherited ? '继承时用本实体的发起预设示例。' : ''}
          {service ? '留空项运行时保持原值，预览按预设估算。' : '未填写的参数使用预设值。'}发起与被推共用参数覆盖。
        </small>
        {num('pushSpeed')}
        <label>
          <span>推动曲线</span>
          <select value={p.pushCurve ?? ''} onChange={(e) => update('pushCurve', e.target.value)}>
            <option value="">{service ? '保持原值' : '预设 · 匀速'}</option>
            {Object.entries(pushCurves).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {flag('pushFollow')}
        <details>
          <summary>接近与跟进</summary>
          {num('pushApproachDistance')}
          <small>0 直接起步，最大接近距离为 0.45 格。</small>
          {num('pushContactSpeed')}
          {num('pushPause')}
          {num('pushReleaseSpeed')}
          {flag('pushKeepContact')}
          {num('pushFollowDelay')}
          {config.pushKeepContact && (!config.pushFollow || config.pushFollowDelay > 0) && (
            <small>保持接触需要开启跟进且跟进延迟为 0。</small>
          )}
        </details>
        <details>
          <summary>脱离与惯性</summary>
          {num('pushTargetSpeed')}
          {flag('pushGlide')}
          {num('pushSlideTiles')}
          {num('pushDeceleration')}
          {num('pushMinSpeed')}
        </details>
      </div>
    </details>
  );
}
