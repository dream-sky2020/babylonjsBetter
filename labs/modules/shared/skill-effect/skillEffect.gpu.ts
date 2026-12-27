type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };

// One outstanding query. Poll on later frames, never wait for the GPU.
export class EffectGpuTimer {
  private gl?: WebGL2RenderingContext;
  private ext?: TimerExtension;
  private pending?: WebGLQuery;
  private unavailable = false;
  status = '未启用';

  reset() {
    if (this.pending) this.gl?.deleteQuery(this.pending);
    this.pending = undefined;
    this.unavailable = false;
    this.ext = undefined;
    this.gl = undefined;
    this.status = '未启用';
  }

  begin(context: () => WebGL2RenderingContext | null, active: boolean, sample: (ms: number) => void) {
    if (this.unavailable) return false;
    if (!active && !this.pending) {
      this.status = '等待特效';
      return false;
    }
    const gl = this.gl ?? context();
    if (gl?.isContextLost()) {
      this.reset();
      this.status = '上下文丢失';
      return false;
    }
    const ext = this.ext ?? gl?.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
    if (!gl || !ext) {
      this.unavailable = true;
      this.status = '当前环境不支持 GPU 计时';
      return false;
    }
    this.gl = gl;
    this.ext = ext;
    const target = ext.TIME_ELAPSED_EXT;
    if (gl.getQuery(target, gl.CURRENT_QUERY)) {
      this.status = '其他计时器占用';
      return false;
    }
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      if (this.pending) gl.deleteQuery(this.pending);
      this.pending = undefined;
      this.status = '时钟中断，已丢弃本次结果';
      return false;
    }
    if (this.pending) {
      if (!gl.getQueryParameter(this.pending, gl.QUERY_RESULT_AVAILABLE)) return false;
      const ns = gl.getQueryParameter(this.pending, gl.QUERY_RESULT);
      gl.deleteQuery(this.pending);
      this.pending = undefined;
      if (Number.isFinite(ns) && ns >= 0) sample(ns / 1e6);
    }
    if (!active) {
      this.status = '等待特效';
      return false;
    }
    const query = gl.createQuery();
    if (!query) {
      this.status = '无法创建计时查询';
      return false;
    }
    gl.beginQuery(target, query);
    this.pending = query;
    this.status = '异步采样';
    return true;
  }

  end() {
    this.gl!.endQuery(this.ext!.TIME_ELAPSED_EXT);
  }
}
