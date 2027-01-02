export const ko = {
  'tab.edit': '편집',
  'tab.preview': '미리보기',
  'tab.zones': '구역',
  'action.open': '열기',
  'action.saveRpage': '.rpage 저장',
  'action.savePdf': 'PDF 저장',
  'action.copyLink': '링크 복사',
  'action.close': '닫기',
  'editor.label': '노션·마크다운 입력',
  'editor.placeholder': '노션이나 텍스트를 붙여넣으세요…',
  'preview.title': 'A4 PDF 미리보기',
  'shortcuts.title': '단축키',
  'shortcuts.help': '단축키 도움말',
  'outline.label': '목차',
  'language.label': '언어',
  'chars': '{count}자',
} as const;

export type MessageKey = keyof typeof ko;
export type Messages = Record<MessageKey, string>;
