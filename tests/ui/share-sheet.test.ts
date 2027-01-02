import { describe, expect, it } from 'vitest';
import { createShareSheet, type ShareSheetAdapter } from '../../src/ui/share-sheet';
import { SHARE_DICT } from '../../src/i18n/share';

type N = any;
const make = (tag: string): N => {
  const n: N = { tag, children: [], attrs: {}, on: {}, textContent: '', value: '', hidden: false, className: '' };
  n.appendChild = (c: N) => { n.children.push(c); return c; };
  n.append = (...c: N[]) => { n.children.push(...c); };
  n.setAttribute = (k: string, v: string) => { n.attrs[k] = v; };
  n.addEventListener = (k: string, f: (e?: unknown) => void) => { n.on[k] = f; };
  n.focus = () => {};
  return n;
};
const doc = { createElement: make } as unknown as Document;
const all = (n: N): N[] => [n, ...n.children.flatMap(all)];
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(over: Partial<ShareSheetAdapter> = {}) {
  const calls: unknown[] = [];
  const adapter: ShareSheetAdapter = {
    setVisibility: async (v) => { calls.push(['vis', v]); },
    createCode: async (s) => { calls.push(['code', s]); return { codeId: 'c1', secret: 'ABCDE12345' }; },
    rotateCode: async () => ({ codeId: 'c2', secret: 'ZZZZZ99999' }),
    revoke: async (id) => { calls.push(['revoke', id]); },
    invite: async () => {}, createGroup: async () => {}, setOption: async () => {}, copy: async () => {}, confirm: () => true,
    ...over,
  };
  const sheet = createShareSheet(doc, 'ko', adapter);
  const nodes = all(sheet.el as N);
  const btn = (label: string) => nodes.find((n) => n.tag === 'button' && n.textContent === label)!;
  const [visibility, , perm, ttl, uses] = nodes.filter((n) => n.tag === 'select'); // 둘째는 초대 권한
  const secret = nodes.find((n) => n.tag === 'code')!;
  return { sheet, calls, nodes, btn, visibility, perm, ttl, uses, secret };
}

describe('축12 공유 시트', () => {
  it('기본은 비공개 · 숨김 · 코드 기본값은 보기/24시간/5회', () => {
    const s = setup();
    expect((s.sheet.el as N).hidden).toBe(true);
    expect([s.visibility.value, s.perm.value, s.ttl.value, s.uses.value]).toEqual(['private', 'view', '86400000', '5']);
  });
  it('편집 코드는 만료·횟수를 묶는다', () => {
    const s = setup();
    s.ttl.value = '604800000'; s.uses.value = '10'; s.perm.value = 'edit'; s.perm.on.change();
    expect([s.ttl.value, s.uses.value]).toEqual(['86400000', '5']);
  });
  it('코드는 발급 뒤 한 번 보이고 닫으면 지운다 · 회수는 확인 뒤', async () => {
    const s = setup();
    s.btn('코드 링크 만들기').on.click(); await tick();
    expect(s.secret.textContent).toBe('ABCDE12345');
    s.btn('접근 회수').on.click(); await tick();
    expect(s.calls).toContainEqual(['revoke', 'c1']);
    expect(s.secret.textContent).toBe('');
    s.btn('코드 링크 만들기').on.click(); await tick();
    s.sheet.close();
    expect(s.secret.textContent).toBe('');
  });
  it('서버가 거절하면 공개 범위를 되돌린다', async () => {
    const s = setup({ setVisibility: async () => { throw new Error('no'); } });
    s.visibility.value = 'code'; s.visibility.on.change(); await tick();
    expect(s.visibility.value).toBe('private');
  });
  it('세 언어 키가 같고 비어 있지 않다', () => {
    const keys = Object.keys(SHARE_DICT.ko);
    for (const d of Object.values(SHARE_DICT)) {
      expect(Object.keys(d)).toEqual(keys);
      expect(Object.values(d).every((v) => v.trim() !== '')).toBe(true);
    }
  });
});
