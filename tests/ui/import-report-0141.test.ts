import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildImportReport,
  countMarkdown,
  createImportReportController,
  findHeadingCandidates,
  headingLevelOf,
  IMPORT_REPORT_MESSAGES,
  promoteHeadings,
  reportSummary,
} from '../../src/ui/import-report';

const sample = [
  '제1장 시작',
  '',
  '본문 첫 문단입니다.',
  '',
  '1. 배경',
  '',
  '| 가 | 나 |',
  '|---|---|',
  '| 1 | 2 |',
  '',
  '**요약**',
  '',
  '1.1 세부 항목',
  '',
  '![그림](a.png) 설명[^1]',
  '',
  '- 하나',
  '- 둘',
  '',
  '[^1]: 각주입니다.',
].join('\n');

describe('0141 import quality report', () => {
  it('counts headings, tables, footnotes, images and list items, skipping code fences', () => {
    const c = countMarkdown('# A\n\n```\n# not\n| x |\n```\n\n| a |\n| b |\n\n| c |\n\n[^n]: x\n![i](p) ![j](q)\n- a\n2. b');
    expect(c).toEqual({ headings: 1, tables: 2, footnotes: 1, images: 2, listItems: 2 });
  });

  it('finds standalone heading-like lines only, with levels', () => {
    expect(findHeadingCandidates(sample)).toEqual([0, 4, 10, 12]);
    expect(headingLevelOf('제1장 시작')).toBe(1);
    expect(headingLevelOf('1. 배경')).toBe(2);
    expect(headingLevelOf('1.1 세부 항목')).toBe(3);
    expect(headingLevelOf('**요약**')).toBe(2);
    for (const no of ['본문 첫 문단입니다.', '1. 이것은 문장입니다.', '# 이미 제목', '- 목록', '']) expect(headingLevelOf(no)).toBe(0);
    // 붙어 있는 번호 목록은 후보가 아니다
    expect(findHeadingCandidates('1. 가\n2. 나')).toEqual([]);
  });

  it('promotes candidates to markdown headings', () => {
    const out = promoteHeadings(sample, findHeadingCandidates(sample));
    expect(out.split('\n')[0]).toBe('# 제1장 시작');
    expect(out.split('\n')[4]).toBe('## 1. 배경');
    expect(out.split('\n')[10]).toBe('## 요약');
    expect(out.split('\n')[12]).toBe('### 1.1 세부 항목');
    expect(countMarkdown(out).headings).toBe(4);
    expect(findHeadingCandidates(out)).toEqual([]);
  });

  it('lists real losses and stays quiet when there are none', () => {
    const r = buildImportReport(sample, { truncated: true, externalLinks: 2 });
    expect(r.losses).toEqual([
      { label: '64 KiB를 넘는 뒷부분', count: 1 },
      { label: '외부 연결(주소 글자만 옮김)', count: 2 },
    ]);
    expect(reportSummary(r)).toContain('누락 3건');
    const quiet = buildImportReport('# 제목\n\n본문.');
    expect(quiet.losses).toEqual([]);
    expect(quiet.headingCandidates).toEqual([]);
    expect(reportSummary(quiet, { textOnly: true })).toBe(
      '제목 1개 · 표 0개 · 각주 0개 · 그림 0개 · 목록 0줄 옮김 · 누락 0건 · 그림·글꼴 서식은 옮기지 않음',
    );
  });

  it('controller promotes, undoes in one step, and refuses stale, locked or oversize text', () => {
    let text = sample;
    let locked = false;
    const ctl = createImportReportController({ getText: () => text, setText: (t) => (text = t), canSetText: () => !locked });
    ctl.show(text);
    expect(ctl.report()?.headingCandidates.length).toBe(4);
    expect(ctl.promote()).toBe(IMPORT_REPORT_MESSAGES.PROMOTED(4));
    expect(text.startsWith('# 제1장 시작')).toBe(true);
    expect(ctl.report()?.counts.headings).toBe(4);
    expect(ctl.undo()).toBe(IMPORT_REPORT_MESSAGES.UNDONE);
    expect(text).toBe(sample);
    expect(ctl.report()?.headingCandidates.length).toBe(4);
    ctl.promote();
    text += '\n편집';
    expect(ctl.undo()).toBe(IMPORT_REPORT_MESSAGES.STALE);
    text = sample;
    locked = true;
    expect(ctl.promote()).toBe(IMPORT_REPORT_MESSAGES.LOCKED);
    expect(text).toBe(sample);
    locked = false;
    text = ('1. 가\n\n' as string).repeat(65_536 / 8);
    expect(ctl.promote()).toBe(IMPORT_REPORT_MESSAGES.TOO_LARGE);
    expect(createImportReportController({ getText: () => '본문.', setText: () => {} }).promote()).toBe(IMPORT_REPORT_MESSAGES.NONE);
  });

  it('is wired into app.ts for office and .md/.txt imports, free and without new gates', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toContain("from './import-report'");
    expect(app).toContain('importReport.el');
    expect(app).toMatch(/importReport\.show\(out\.markdown, \{[\s\S]*?truncated:[\s\S]*?externalLinks:[\s\S]*?textOnly: true/);
    expect(app).toContain('importReport.show(imported.markdown)');
    const src = readFileSync('src/ui/import-report.ts', 'utf8');
    expect(src).not.toMatch(/innerHTML|isPro|fetch\(|localStorage|indexedDB/);
    const idx = readFileSync('src/lib/doc-import/index.ts', 'utf8');
    expect(idx).toContain('{ truncated: true }');
  });
});
