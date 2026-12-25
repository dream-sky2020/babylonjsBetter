import { useEffect, useRef, type CSSProperties } from 'react';

const modes = {
  default: '预设渐变',
  black: '纯黑',
  white: '纯白',
  gray: '灰色',
  checker: '棋盘格',
  custom: '自定义图片',
};
export type CanvasBackground = {
  mode: keyof typeof modes;
  image?: { url: string; name: string };
};

export function backgroundStyle({ mode, image }: CanvasBackground, scale = 1): CSSProperties {
  if (mode === 'default') return {};
  if (mode === 'custom' && image) {
    return { background: `#17191d url("${image.url}") center / cover no-repeat` };
  }
  if (mode === 'checker') {
    return {
      background: `repeating-conic-gradient(#484b50 0 25%, #33363a 0 50%) 0 0 / ${32 * scale}px ${32 * scale}px`,
    };
  }
  return { background: mode === 'gray' ? '#808080' : mode };
}

export function BackgroundPicker({
  value,
  change,
  warn,
}: {
  value: CanvasBackground;
  change(next: CanvasBackground): void;
  warn(message: string): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const version = useRef(0);
  const url = value.image?.url;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(
    () => () => {
      version.current++;
    },
    [],
  );

  async function selectFile(file: File) {
    const request = ++version.current;
    const candidate = URL.createObjectURL(file);
    const image = new Image();
    image.src = candidate;
    try {
      await image.decode();
      if (version.current === request) {
        change({ mode: 'custom', image: { url: candidate, name: file.name } });
        return;
      }
    } catch {
      if (version.current === request) warn('背景图无法读取，请选择有效的 PNG、JPEG 或 WebP 文件。');
    }
    URL.revokeObjectURL(candidate);
  }

  return (
    <div className="canvas-background-picker">
      <label>
        背景
        <select
          aria-label="画布背景"
          value={value.mode}
          onChange={(event) => {
            const mode = event.target.value as CanvasBackground['mode'];
            version.current++;
            if (mode === 'custom' && !value.image) input.current?.click();
            else change({ ...value, mode });
          }}
        >
          {Object.entries(modes).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <input
        hidden
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void selectFile(file);
        }}
      />
      <button
        type="button"
        title={value.image?.name ?? '选择本机图片，保持比例居中铺满，仅用于本次预览'}
        onClick={() => input.current?.click()}
      >
        选择背景图
      </button>
      {value.image && (
        <button
          type="button"
          aria-label="清除背景图"
          title="清除背景图"
          onClick={() => {
            version.current++;
            change({ mode: value.mode === 'custom' ? 'default' : value.mode });
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
