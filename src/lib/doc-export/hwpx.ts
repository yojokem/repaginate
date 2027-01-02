// 기둥2: .hwpx(OWPML) 최소 내보내기. 브라우저 로컬 · 서버 전송 0.
// [미확인] 한글(한컴오피스)에서 여는 것은 검증하지 못했다. 검증한 범위는 XML 정합과 저장소 가져오기 왕복뿐.
import { markdownToBlocks, xmlText, type Block, type Run } from './blocks';
import { buildZip } from './zip';

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = ['app:app', 'hp:paragraph', 'hs:section', 'hc:core', 'hh:head']
  .map((p) => { const [k, v] = p.split(':'); return `xmlns:${k}="http://www.hancom.co.kr/hwpml/2011/${v}"`; })
  .join(' ');
const LANGS = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'];
const HEADING_SIZE = [1600, 1400, 1300, 1200, 1100, 1100];

// charPr id: 0 본문, 1 굵게, 2 기울임, 3 굵게+기울임, 4~9 제목 1~6
const charIdOf = (r: Run): number => (r.bold ? 1 : 0) + (r.italic ? 2 : 0);

function charPr(id: number, height: number, bold: boolean, italic: boolean): string {
  const per = (tag: string, v: number) => `<hh:${tag} hangul="${v}" latin="${v}" hanja="${v}" japanese="${v}" other="${v}" symbol="${v}" user="${v}"/>`;
  return `<hh:charPr id="${id}" height="${height}" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">${per('fontRef', 0)}${per('ratio', 100)}${per('spacing', 0)}${per('relSz', 100)}${per('offset', 0)}${italic ? '<hh:italic/>' : ''}${bold ? '<hh:bold/>' : ''}</hh:charPr>`;
}

function header(): string {
  const fonts = LANGS.map((l) => `<hh:fontface lang="${l}" fontCnt="1"><hh:font id="0" face="함초롬바탕" type="TTF" isEmbedded="0"/></hh:fontface>`).join('');
  const side = (tag: string, type: string) => `<hh:${tag} type="${type}" width="0.12 mm" color="#000000"/>`;
  const borderFill = (id: number, type: string) =>
    `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${side('leftBorder', type)}${side('rightBorder', type)}${side('topBorder', type)}${side('bottomBorder', type)}</hh:borderFill>`;
  const chars = [charPr(0, 1000, false, false), charPr(1, 1000, true, false), charPr(2, 1000, false, true), charPr(3, 1000, true, true), ...HEADING_SIZE.map((h, i) => charPr(4 + i, h, true, false))].join('');
  const paraPr = '<hh:paraPr id="0" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0"><hh:align horizontal="JUSTIFY" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/><hh:border borderFillIDRef="1"/></hh:paraPr>';
  return `${HEAD}<hh:head ${NS} version="1.4" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList><hh:fontfaces itemCnt="7">${fonts}</hh:fontfaces><hh:borderFills itemCnt="2">${borderFill(1, 'NONE')}${borderFill(2, 'SOLID')}</hh:borderFills><hh:charProperties itemCnt="10">${chars}</hh:charProperties><hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties><hh:paraProperties itemCnt="1">${paraPr}</hh:paraProperties><hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles></hh:refList></hh:head>`;
}

const t = (text: string, charId: number): string => `<hp:run charPrIDRef="${charId}"><hp:t>${xmlText(text)}</hp:t></hp:run>`;
const p = (inner: string): string => `<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${inner}</hp:p>`;

function table(rows: Run[][][], id: number): string {
  const cols = rows[0].length;
  const width = Math.floor(42520 / cols);
  const body = rows
    .map((r, ri) => `<hp:tr>${r.map((c, ci) => `<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="2"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER">${p(c.length ? c.map((x) => t(x.text, charIdOf(x))).join('') : t('', 0))}</hp:subList><hp:cellAddr colAddr="${ci}" rowAddr="${ri}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${width}" height="1800"/><hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>`).join('')}</hp:tr>`)
    .join('');
  return p(`<hp:run charPrIDRef="0"><hp:tbl id="${id}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${cols}" cellSpacing="0" borderFillIDRef="2" noAdjust="0"><hp:sz width="${width * cols}" widthRelTo="ABSOLUTE" height="${rows.length * 1800}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="510" right="510" top="141" bottom="141"/>${body}</hp:tbl></hp:run>`);
}

function section(blocks: Block[]): string {
  const counters: number[] = [];
  const paragraphs = blocks.map((b, i) => {
    if (b.kind !== 'item') counters.length = 0;
    if (b.kind === 'heading') return p(b.runs.map((r) => t(r.text, 3 + b.level)).join(''));
    if (b.kind === 'table') return table(b.rows, i + 1);
    const runs = b.runs.map((r) => t(r.text, charIdOf(r))).join('');
    if (b.kind === 'para') return p(runs);
    counters.length = b.level + 1;
    counters[b.level] = (counters[b.level] ?? 0) + 1;
    return p(t(`${'  '.repeat(b.level)}${b.ordered ? `${counters[b.level]}.` : '•'} `, 0) + runs);
  });
  // 첫 문단에 구역(용지 A4) 설정을 둔다.
  const secPr = '<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="0" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY"><hp:margin header="4252" footer="4252" gutter="0" left="8504" right="8504" top="5668" bottom="4252"/></hp:pagePr></hp:secPr></hp:run>';
  return `${HEAD}<hs:sec ${NS}>${p(secPr)}${paragraphs.join('')}</hs:sec>`;
}

export function markdownToHwpx(markdown: string): Uint8Array {
  return buildZip([
    ['mimetype', 'application/hwp+zip'],
    ['version.xml', `${HEAD}<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="1" xmlVersion="1.4" application="Repaginate" appVersion="0.1"/>`],
    ['Contents/header.xml', header()],
    ['Contents/section0.xml', section(markdownToBlocks(markdown))],
    ['Contents/content.hpf', `${HEAD}<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id=""><opf:metadata><opf:language>ko</opf:language></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`],
    ['META-INF/container.xml', `${HEAD}<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>`],
    ['META-INF/manifest.xml', `${HEAD}<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>`],
  ]);
}
