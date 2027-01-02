/**
 * 0190 · ARCHITECTURE-v2 축2 (1259): Repaginate Document IR v2 타입 골격.
 * 참조 패턴: ProseMirror/Lexical 문서 모델(블록 + 인라인 marks) · Figma Frame(구역 = 독립 레이어).
 * - 단일 IR → 다중 출력(Live Renderer · Typst 인쇄 · HTML/MD · DOCX/HWPX). 이 파일은 타입만 정의한다.
 * - 런타임 의존성·DOM·네트워크·저장소 0.
 */

export const IR_VERSION = 2 as const;

export type PageSizeName = 'A4' | 'Letter' | 'A5' | 'B5';
export interface CustomPageSize {
  widthMm: number;
  heightMm: number;
}
export interface PageSetup {
  size: PageSizeName | CustomPageSize;
  orientation: 'portrait' | 'landscape';
  /** 바깥 여백(mm) */
  marginMm: number;
}

export interface TypographyStyle {
  fontPt: number;
  /** 줄간격 배수(1.0~3.0) */
  lineHeight: number;
  /** 자간(em, -0.1~0.5) */
  letterSpacingEm: number;
  /** 문단 간격(pt) */
  paragraphSpacingPt: number;
  /** 첫 줄 들여쓰기(em) */
  firstLineIndentEm: number;
}

export interface HeaderFooter {
  header?: string;
  footer?: string;
  pageNumber: { on: boolean; format: 'n' | 'n/N'; position: 'left' | 'center' | 'right' };
}

export type InlineMark = 'bold' | 'italic' | 'code' | 'link' | 'footnote';
export interface Inline {
  text: string;
  marks?: InlineMark[];
  /** mark에 link가 있을 때만: http·https·mailto만 허용 */
  href?: string;
}

export type BlockType =
  | 'paragraph'
  | 'heading'
  | 'list'
  | 'table'
  | 'code'
  | 'quote'
  | 'rule'
  | 'pagebreak';

export interface ListItem {
  inlines: Inline[];
  /** 체크박스 항목이면 true/false, 아니면 생략 */
  checked?: boolean;
  /** 들여쓰기 깊이 0~5 */
  depth: number;
}

export interface Block {
  id: string;
  type: BlockType;
  /** heading 1~4 */
  level?: number;
  /** paragraph·heading·quote */
  inlines?: Inline[];
  /** list */
  ordered?: boolean;
  items?: ListItem[];
  /** table: 첫 행 = 머리행 */
  rows?: Inline[][][];
  align?: ('left' | 'center' | 'right' | null)[];
  /** code: 원문 보존 */
  code?: string;
  lang?: string;
}

export type ZoneMode = 'text' | 'markdown' | 'table' | 'code' | 'callout' | 'aside';

export interface ZoneLayout {
  columns: 1 | 2 | 3 | 4;
  /** 단 간격(mm) */
  columnGapMm?: number;
  /** 단 구분선 */
  columnRule?: boolean;
  marginOverrideMm?: number;
  typographyOverride?: Partial<TypographyStyle>;
}

export interface Zone {
  id: string;
  name?: string;
  order: number;
  mode: ZoneMode;
  locked: boolean;
  aiAllowed: boolean;
  /** 원문(content.md) 기준 UTF-16 오프셋. 렌더·선택 동기화용 */
  range: { from: number; to: number };
  layout?: ZoneLayout;
  /** 사용자가 직접 만든 구역이면 true, 구역 밖 본문을 감싼 암묵 구역이면 false */
  explicit: boolean;
  blocks: Block[];
}

export interface DocumentMeta {
  id: string;
  title: string;
  language: 'ko' | 'en' | 'ja';
  createdAt: string;
  updatedAt: string;
}

export interface DocumentIR {
  irVersion: typeof IR_VERSION;
  meta: DocumentMeta;
  pageSetup: PageSetup;
  styles: { defaults: TypographyStyle };
  headerFooter: HeaderFooter;
  zones: Zone[];
}
