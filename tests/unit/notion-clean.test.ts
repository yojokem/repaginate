import { describe, it, expect } from 'vitest';
import { cleanNotionMarkdown, countPasteFixes } from '../../src/lib/notion-clean';

const ID = '0123456789abcdef0123456789abcdef';

describe('cleanNotionMarkdown', () => {
  it('콜아웃(<aside>)을 인용 블록으로, HTML 출력 0', () => {
    const r = cleanNotionMarkdown(`<aside>\n💡 중요한 점\n</aside>`);
    expect(r.markdown).toBe('> 💡 중요한 점');
    expect(r.markdown).not.toMatch(/<[a-z]/i);
    expect(r.fixes.callout).toBe(1);
  });

  it('한 줄 콜아웃도 처리', () => {
    expect(cleanNotionMarkdown('<aside>📌 메모</aside>').markdown).toBe('> 📌 메모');
  });

  it('토글(<details>/<summary>)을 굵은 제목 + 본문으로', () => {
    const r = cleanNotionMarkdown(`<details>\n<summary>펼치기 제목</summary>\n\n본문\n\n</details>`);
    expect(r.markdown).toBe('**펼치기 제목**\n\n본문\n');
    expect(r.markdown).not.toMatch(/<\/?(details|summary)/i);
    expect(r.fixes.details).toBe(1);
  });

  it('summary 안의 태그·스크립트는 텍스트로 남지 않는다(HTML 재출력 0)', () => {
    const r = cleanNotionMarkdown(`<details>\n<summary><img src=x onerror=alert(1)>제목</summary>\n</details>`);
    expect(r.markdown).toBe('**제목**');
  });

  it('넓은 표는 손대지 않는다', () => {
    const t = '| a | b | c | d | e | f | g | h |\n|---|---|---|---|---|---|---|---|\n| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |';
    expect(cleanNotionMarkdown(t).markdown).toBe(t);
    expect(countPasteFixes(t)).toBe(0);
  });

  it('코드 펜스 내부는 원문 보존(<aside>·ID 모두)', () => {
    const src = '```\n<aside>x</aside>\n[a](Page%20' + ID + '.md)\n```';
    expect(cleanNotionMarkdown(src).markdown).toBe(src);
    expect(countPasteFixes(src)).toBe(0);
  });

  it('노션 링크 대상의 32자리 ID만 제거', () => {
    const r = cleanNotionMarkdown(`[회의록](%ED%9A%8C%EC%9D%98%EB%A1%9D%20${ID}.md)`);
    expect(r.markdown).toBe('[회의록](%ED%9A%8C%EC%9D%98%EB%A1%9D.md)');
    expect(r.fixes.notion_id).toBe(1);
  });

  it('첨부 파일명 줄의 ID 제거', () => {
    expect(cleanNotionMarkdown(`예산표 ${ID}.csv`).markdown).toBe('예산표.csv');
  });

  it('본문 속 일반 32자리 해시는 보존(경계)', () => {
    const s = `커밋 해시 ${ID} 확인`;
    expect(cleanNotionMarkdown(s).markdown).toBe(s);
    const s2 = `sha: ${ID}`;
    expect(cleanNotionMarkdown(s2).markdown).toBe(s2);
  });

  it('31·33자리는 ID로 보지 않는다', () => {
    const s31 = `[a](x%20${ID.slice(1)}.md)`;
    const s33 = `[a](x%20${ID}0.md)`;
    expect(cleanNotionMarkdown(s31).markdown).toBe(s31);
    expect(cleanNotionMarkdown(s33).markdown).toBe(s33);
  });

  it('멱등', () => {
    const src = `<aside>\n메모\n</aside>\n[p](P%20${ID}.md)`;
    const once = cleanNotionMarkdown(src).markdown;
    expect(cleanNotionMarkdown(once).markdown).toBe(once);
    expect(countPasteFixes(once)).toBe(0);
  });

  it('countPasteFixes는 실제 처리 건수만, 변경 없으면 0', () => {
    expect(countPasteFixes('그냥 문단')).toBe(0);
    expect(countPasteFixes(`<aside>a</aside>\n[p](P%20${ID}.md)`)).toBe(2);
  });

  it('~~~ 펜스 내부 원문 보존, 닫는 펜스는 같은 문자·길이 이상만 (MED-319-1)', () => {
    const src = `~~~\n[a](p%20${ID}.md)\n\`\`\`\n[b](q%20${ID}.md)\n~~~\n[c](r%20${ID}.md)`;
    const r = cleanNotionMarkdown(src);
    expect(r.markdown).toBe(`~~~\n[a](p%20${ID}.md)\n\`\`\`\n[b](q%20${ID}.md)\n~~~\n[c](r.md)`);
    expect(r.fixes.notion_id).toBe(1);
    const long = `\`\`\`\`\n\`\`\`\n[a](p%20${ID}.md)\n\`\`\`\`\n[c](r%20${ID}.md)`;
    expect(cleanNotionMarkdown(long).markdown).toBe(`\`\`\`\`\n\`\`\`\n[a](p%20${ID}.md)\n\`\`\`\`\n[c](r.md)`);
  });

  it('인라인 코드 안은 정리하지 않는다 (LOW-319-2)', () => {
    const src = `\`[a](p%20${ID}.md)\` 와 [b](q%20${ID}.md)`;
    expect(cleanNotionMarkdown(src).markdown).toBe(`\`[a](p%20${ID}.md)\` 와 [b](q.md)`);
  });

  it('닫히지 않은 <aside>는 원문 유지 (LOW-319-3)', () => {
    const src = `<aside>\n메모\n\n본문`;
    const r = cleanNotionMarkdown(src);
    expect(r.markdown).toBe(src);
    expect(r.fixes.callout).toBe(0);
  });

  it('countPasteFixes는 결과 객체 재사용 (LOW-319-4)', () => {
    const r = cleanNotionMarkdown(`<aside>a</aside>\n[p](P%20${ID}.md)`);
    expect(countPasteFixes(r)).toBe(2);
  });
});
