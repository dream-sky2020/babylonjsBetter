import { invokeNative, isElectronRuntime } from '@/runtime/nativeBridge';

type CropTarget = object;
type CaptureWindow = Window & { CropTarget?: { fromElement(element: Element): Promise<CropTarget> } };
type CroppableTrack = MediaStreamTrack & { cropTo?(target: CropTarget): Promise<void> };

async function captureTabRegion(
  stage: HTMLElement,
  cropTarget: NonNullable<CaptureWindow['CropTarget']>,
  signal: AbortSignal,
): Promise<Blob> {
  const options = { video: true, audio: false, preferCurrentTab: true, surfaceSwitching: 'exclude' };
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const captureSignal = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
  const stop = () => stream.getTracks().forEach(track => track.stop());
  captureSignal.addEventListener('abort', stop, { once: true });
  const video = document.createElement('video');
  video.muted = true;
  try {
    captureSignal.throwIfAborted();
    const [track] = stream.getVideoTracks() as CroppableTrack[];
    if (!track?.cropTo || track.getSettings().displaySurface !== 'browser') {
      throw new Error('请选择当前 Lab 标签页。');
    }
    try { await track.cropTo(await cropTarget.fromElement(stage)); }
    catch {
      captureSignal.throwIfAborted();
      throw new Error('请选择当前 Lab 标签页，并保持游戏视口可见。');
    }
    captureSignal.throwIfAborted();
    video.srcObject = stream;
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        video.cancelVideoFrameCallback(frame);
        reject(captureSignal.reason);
      };
      const frame = video.requestVideoFrameCallback(() => {
        captureSignal.removeEventListener('abort', abort);
        resolve();
      });
      captureSignal.addEventListener('abort', abort, { once: true });
      void video.play().catch(error => {
        video.cancelVideoFrameCallback(frame);
        captureSignal.removeEventListener('abort', abort);
        reject(error);
      });
    });
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context || !canvas.width || !canvas.height) throw new Error('没有可用的截图画面。');
    context.drawImage(video, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('无法生成 PNG。'));
    }, 'image/png'));
  } finally {
    video.srcObject = null;
    captureSignal.removeEventListener('abort', stop);
    stop();
  }
}

export function mountLabViewportScreenshot(
  after: HTMLElement,
  stage: HTMLElement,
  labName: string,
  setStatus: (message: string, error?: boolean) => void,
): () => void {
  const electron = isElectronRuntime();
  const cropTarget = (window as CaptureWindow).CropTarget;
  const tabCapture = cropTarget && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
    && typeof HTMLVideoElement.prototype.requestVideoFrameCallback === 'function';
  const controller = new AbortController();
  const { signal } = controller;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '完整画面截图';
  button.dataset.labViewportScreenshot = '';
  button.title = electron ? '下载含立绘、对白和 HUD 的游戏视口 PNG'
    : tabCapture ? '选择当前标签页，下载含立绘、对白和 HUD 的游戏视口 PNG'
      : '请在桌面应用或支持标签页区域截图的浏览器中使用';
  button.disabled = !electron && !tabCapture;
  after.after(button);

  button.onclick = async () => {
    const { left, top, right, bottom, width, height } = stage.getBoundingClientRect();
    if (width < 1 || height < 1) {
      setStatus('当前没有可截图的游戏视口。', true);
      return;
    }
    button.disabled = true;
    let objectUrl: string | undefined;
    try {
      let url: unknown;
      if (electron) {
        url = await invokeNative<string, 'lab:capture-viewport'>('lab:capture-viewport', { left, top, right, bottom });
      } else {
        setStatus('请在浏览器弹窗中选择当前 Lab 标签页。');
        const blob = await captureTabRegion(stage, cropTarget!, signal);
        url = objectUrl = URL.createObjectURL(blob);
      }
      if (signal.aborted) return;
      if (typeof url !== 'string') throw new Error('无法生成 PNG。');
      const link = document.createElement('a');
      link.href = url;
      link.download = `${labName}-viewport-${new Date().toISOString().replaceAll(':', '-')}.png`;
      link.click();
      setStatus('已开始下载完整画面截图。');
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof DOMException && error.name === 'NotAllowedError') setStatus('未授权当前标签页截图。');
      else setStatus(error instanceof Error ? error.message : '无法生成完整画面截图。', true);
    } finally {
      if (objectUrl) {
        const url = objectUrl;
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      if (!signal.aborted) button.disabled = false;
    }
  };
  return () => { controller.abort(); button.onclick = null; button.remove(); };
}
