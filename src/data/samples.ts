import type { PresetId } from '../lib/rpage-io';

export const SAMPLE_SLUGS = ['cheatsheet', 'minutes', 'report'] as const;
export type SampleSlug = (typeof SAMPLE_SLUGS)[number];

export interface SampleDoc {
  id: PresetId;
  slug: SampleSlug;
  label: string;
  markdown: string;
}

export const SAMPLE_DOCS: readonly SampleDoc[] = [
  {
    id: '2col',
    slug: 'cheatsheet',
    label: '2단 핵심 요약',
    markdown: `# HTTP & REST 핵심 치트시트

## 1. 자주 쓰는 상태 코드
- **200 OK**: 요청 정상 처리 (GET, PUT)
- **201 Created**: 새 리소스 생성 완료 (POST)
- **400 Bad Request**: 파라미터·JSON 형식 오류
- **401 Unauthorized**: 인증 토큰 누락 또는 만료
- **404 Not Found**: 요청 경로에 리소스 없음
- **429 Too Many Requests**: 호출 한도 초과

## 2. 메서드 멱등성
| 메서드 | 멱등성 | 안전성 | 주요 용도 |
|---|---|---|---|
| \`GET\` | O | O | 리소스 조회 |
| \`POST\` | X | X | 신규 생성 |
| \`PUT\` | O | X | 전체 교체 |
| \`DELETE\` | O | X | 리소스 삭제 |`,
  },
  {
    id: 'outline',
    slug: 'minutes',
    label: '노션 회의록 개조식',
    markdown: `# 주간 제품 스프린트 회의록

- **일시**: 2026년 1월 1주차 정기 점검
- **목표**: 첫 화면 이탈률 개선 및 모바일 저장 동선 정리

## 1. 논의 요약
- 첫 방문 사용자가 빈 화면에서 3초 안에 결과를 보도록 샘플 버튼 3종 배치
- 모바일 인앱 브라우저 진입 시 상단 1줄 외부 브라우저 전환 안내 추가

## 2. 결정 사항
- [x] 핵심 조판 엔진 브라우저 로컬 처리 확정 (서버 비용 $0)
- [ ] 모바일 Safari 3페이지 출력 실기기 점검
- [ ] 배포 전 오픈소스 라이선스 고지 파일 반영`,
  },
  {
    id: 'report',
    slug: 'report',
    label: 'A4 정리 리포트',
    markdown: `# 클라이언트 로컬 처리 방식 도입 검토

## 1. 배경
문서 조판 도구는 서버 렌더링 시 운영비가 선형 상승하며 원문 외부 전송 부담이 발생합니다.

## 2. 방식 비교
| 구분 | 서버 렌더링 | 브라우저 로컬(WASM) |
|---|---|---|
| 서버 고정비 | 월 과금 발생 | $0 (정적 호스팅) |
| 개인정보·보안 | 원문 서버 전송 | 원문 외부 미전송 |
| 다시 조판하는 속도 | 네트워크 왕복 지연 | 수 밀리초(ms) 수준 |

## 3. 결론
초기 1인 운영 단계에서는 브라우저 로컬(WASM) 방식으로 **고정비 $0**과 **원문 무전송 신뢰성**을 동시에 확보합니다.`,
  },
];

export function findSampleBySlug(slug: SampleSlug): SampleDoc | undefined {
  return SAMPLE_DOCS.find((doc) => doc.slug === slug);
}
