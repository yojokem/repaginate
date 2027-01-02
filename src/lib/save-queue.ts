// 0071 · LOW-744-1: 원문 수정 직후(디바운스 250ms + 조판 시간) 저장을 누르면
// 새 파일명에 직전 문서 PDF가 나가던 창을 닫는다. 버튼은 잠그지 않고(입력 중 깜빡임 0)
// 조판이 대기·진행 중이면 저장 요청을 1회 보관했다가 최신 결과가 오면 그때 저장한다.
export type SaveRequest = 'now' | 'queued' | 'blocked';

export class SaveQueue {
  private stale = false;
  private pending = false;

  /** 조판을 예약할 때마다 호출: 지금 들고 있는 PDF는 원문보다 오래됐다. */
  markStale(): void {
    this.stale = true;
  }

  /** 저장 클릭. canDefer=false(iOS·인앱: 사용자 제스처 필요)면 대기열 없이 막는다. */
  request(canDefer: boolean): SaveRequest {
    if (!this.stale) return 'now';
    if (!canDefer) return 'blocked';
    this.pending = true;
    return 'queued';
  }

  /** 최신 원문의 조판 결과가 반영된 직후 호출. true면 보관된 저장을 지금 실행한다. */
  fresh(): boolean {
    this.stale = false;
    const run = this.pending;
    this.pending = false;
    return run;
  }

  /** 오류·삭제·dispose: 보관된 저장을 버린다(이전 문서 PDF를 저장하지 않음).
   *  0072 · 761-Muse: 보관 중이던 저장을 실제로 버렸으면 true(상태줄 약속 문구를 지워야 함). */
  cancel(): boolean {
    const dropped = this.pending;
    this.pending = false;
    return dropped;
  }

  /** 0193: 들고 있는 PDF가 지금 글과 맞지 않으면 true */
  get isStale(): boolean {
    return this.stale;
  }

  get isPending(): boolean {
    return this.pending;
  }
}
