// Czas GPU klatki (EXT_disjoint_timer_query_webgl2, wyniki przychodzą z opóźnieniem kilku klatek). Tylko do
// pomiarów (tools/perf.mjs): bez rozszerzenia (część przeglądarek) measure() zwraca null.
export class GpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly pending: WebGLQuery[] = [];
  private samples: number[] | null = null;
  private want = 0;
  private done: ((ms: number[] | null) => void) | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  /** Zbiera czasy GPU z `frames` klatek (ms, po kolei). */
  measure(frames: number): Promise<number[] | null> {
    if (!this.ext) return Promise.resolve(null);
    this.samples = [];
    this.want = frames;
    return new Promise((resolve) => (this.done = resolve));
  }

  begin() {
    if (!this.ext || !this.samples) return;
    const q = this.gl.createQuery()!;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.pending.push(q);
  }

  end() {
    if (!this.ext || !this.samples) return;
    const gl = this.gl;
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift()!;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      gl.deleteQuery(q);
      if (!disjoint && ns > 0) this.samples.push(ns / 1e6);
    }
    if (this.samples.length >= this.want) {
      const s = this.samples;
      this.samples = null;
      this.done?.(s);
    }
  }
}
