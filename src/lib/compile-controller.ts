export type CompilerStatus = 'booting' | 'ready' | 'compiling' | 'error';

export class CompileController<TOut> {
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly runCompile: (source: string) => Promise<TOut>,
    private readonly onResult: (out: TOut) => void,
    private readonly onStatus: (status: CompilerStatus, err?: string) => void,
    private readonly debounceMs = 250,
  ) {}

  schedule(typstSource: string): void {
    if (this.timer) clearTimeout(this.timer);
    const currentSeq = ++this.seq;
    this.timer = setTimeout(async () => {
      if (!typstSource.trim()) {
        this.onStatus('ready');
        return;
      }
      this.onStatus('compiling');
      try {
        const out = await this.runCompile(typstSource);
        if (currentSeq !== this.seq) return; // 최신 요청만 반영 (Latest-Wins)
        this.onResult(out);
        this.onStatus('ready');
      } catch (e) {
        if (currentSeq !== this.seq) return;
        this.onStatus('error', e instanceof Error ? e.message : '조판 오류');
      }
    }, this.debounceMs);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.seq++;
  }
}
