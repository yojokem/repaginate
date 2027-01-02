// 축12 (1269 §6 · 1272 B-1~B-7) 공유 시트. 서버가 없어 앱에는 연결하지 않았다(미배선). 판정·저장은 전부 adapter(서버) 몫.
import { shareText, type ShareKey } from '../i18n/share';
import type { Locale } from '../i18n';
import { CODE_DEFAULTS, CODE_EDIT_MAX_TTL_MS, CODE_EDIT_MAX_USES, CODE_TTL_PRESETS_MS, validateCodeSpec, type Permission, type Visibility } from '../server/acl/acl';

export interface ShareSheetAdapter {
  setVisibility(v: Visibility): Promise<void>;
  createCode(spec: { permission: Permission; ttlMs: number; maxUses: number }): Promise<{ codeId: string; secret: string }>;
  rotateCode(codeId: string): Promise<{ codeId: string; secret: string }>;
  revoke(codeId: string): Promise<void>;
  invite(email: string, permission: Permission): Promise<void>;
  createGroup(name: string): Promise<void>;
  setOption(name: 'download' | 'index', on: boolean): Promise<void>;
  copy(text: string): Promise<void>;
  confirm(message: string): boolean;
}

const USES = [1, 5, 10];
const TTL_KEYS: ShareKey[] = ['share.code.expiry.10m', 'share.code.expiry.1h', 'share.code.expiry.24h', 'share.code.expiry.7d'];
const ERROR_KEY = { 'bad-ttl': 'share.code.error.badTtl', 'bad-uses': 'share.code.error.badUses', 'edit-limit': 'share.code.error.editLimit' } as const;

export function createShareSheet(doc: Document, locale: Locale, adapter: ShareSheetAdapter): { el: HTMLElement; open(): void; close(): void } {
  const t = (k: ShareKey, vars?: Record<string, string | number>) => shareText(locale, k, vars);
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
    const n = doc.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  };
  const button = (key: ShareKey, onClick: () => void) => {
    const b = make('button', '', t(key));
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };
  const select = (options: Array<[string, string]>, value: string) => {
    const s = make('select');
    for (const [v, label] of options) {
      const o = make('option', '', label);
      o.value = v;
      s.appendChild(o);
    }
    s.value = value;
    return s;
  };
  const labeled = (key: ShareKey, control: HTMLElement) => {
    const l = make('label', 'rp-share-field');
    l.append(make('span', '', t(key)), control);
    return l;
  };

  const el = make('div', 'rp-share');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', t('share.title'));
  el.hidden = true;
  const box = make('div', 'rp-share-box');
  el.appendChild(box);

  const status = make('p', 'rp-share-status');
  status.setAttribute('role', 'status');
  // 실패 문구 키가 아직 없어(Muse 요청) 서버 오류는 '—'로만 표시하고 성공으로 보이지 않게 한다.
  const run = (job: () => Promise<void>) => {
    status.textContent = '';
    job().catch(() => {
      status.textContent = '—';
    });
  };

  // 코드 원문은 발급 직후 한 번만 보인다. 닫거나 회수하면 지운다(B-1).
  const result = make('div', 'rp-share-result');
  const secret = make('code');
  let current: string | null = null;
  const forget = () => {
    current = null;
    secret.textContent = '';
    result.hidden = true;
  };
  const show = (r: { codeId: string; secret: string }) => {
    current = r.codeId;
    secret.textContent = r.secret;
    result.hidden = false;
  };
  result.append(
    secret,
    make('p', 'rp-share-note', t('share.code.shownOnce')),
    button('share.code.copy', () => run(async () => {
      await adapter.copy(secret.textContent ?? '');
      status.textContent = t('share.copied');
    })),
    button('share.rotate', () => {
      const id = current;
      if (id && adapter.confirm(t('share.rotateConfirm'))) run(async () => show(await adapter.rotateCode(id)));
    }),
    button('share.revoke', () => {
      const id = current;
      if (id && adapter.confirm(t('share.revokeConfirm'))) run(async () => {
        await adapter.revoke(id);
        forget();
      });
    }),
  );
  forget();

  const visibility = select((['private', 'users', 'group', 'code'] as Visibility[]).map((v) => [v, t(`share.visibility.${v}`)]), 'private');
  const permissions = (['view', 'comment', 'edit'] as Permission[]).map((p) => [p, t(`share.permission.${p}`)] as [string, string]);

  const codePart = make('section');
  const perm = select(permissions, CODE_DEFAULTS.permission);
  const ttl = select(CODE_TTL_PRESETS_MS.map((ms, i) => [String(ms), t(TTL_KEYS[i])]), String(CODE_DEFAULTS.ttlMs));
  const uses = select(USES.map((n) => [String(n), t('share.code.maxUsesValue', { count: n })]), String(CODE_DEFAULTS.maxUses));
  const warning = make('p', 'rp-share-note', t('share.code.editWarning'));
  warning.hidden = true;
  perm.addEventListener('change', () => {
    const edit = perm.value === 'edit';
    warning.hidden = !edit;
    // 편집 코드는 만료 24시간 · 5회 이하만 고를 수 있게 한다.
    for (const o of Array.from(ttl.children) as HTMLOptionElement[]) o.disabled = edit && Number(o.value) > CODE_EDIT_MAX_TTL_MS;
    for (const o of Array.from(uses.children) as HTMLOptionElement[]) o.disabled = edit && Number(o.value) > CODE_EDIT_MAX_USES;
    if (edit && Number(ttl.value) > CODE_EDIT_MAX_TTL_MS) ttl.value = String(CODE_EDIT_MAX_TTL_MS);
    if (edit && Number(uses.value) > CODE_EDIT_MAX_USES) uses.value = String(CODE_EDIT_MAX_USES);
  });
  codePart.append(
    make('p', 'rp-share-note', t('share.code.viewOnlyDefault')),
    labeled('share.permission.label', perm),
    labeled('share.code.expiry', ttl),
    labeled('share.code.maxUses', uses),
    warning,
    button('share.code.create', () => {
      const spec = { permission: perm.value as Permission, ttlMs: Number(ttl.value), maxUses: Number(uses.value) };
      const verdict = validateCodeSpec(spec);
      if (verdict !== 'ok') {
        status.textContent = t(ERROR_KEY[verdict]);
        return;
      }
      run(async () => show(await adapter.createCode(spec)));
    }),
    result,
  );

  const usersPart = make('section');
  const email = make('input');
  email.type = 'email';
  email.placeholder = t('share.invite.placeholder');
  const invitePerm = select(permissions, 'view');
  usersPart.append(
    labeled('share.invite.label', email),
    labeled('share.permission.label', invitePerm),
    make('p', 'rp-share-note', t('share.invite.emailBound')),
    button('share.invite.send', () => {
      const to = email.value.trim();
      if (to) run(async () => {
        await adapter.invite(to, invitePerm.value as Permission);
        email.value = '';
        status.textContent = t('share.invite.pending');
      });
    }),
  );

  const groupPart = make('section');
  const groupName = make('input');
  groupName.type = 'text';
  groupName.maxLength = 80;
  groupName.placeholder = t('share.group.namePlaceholder');
  groupName.setAttribute('aria-label', t('share.group.namePlaceholder'));
  groupPart.append(
    groupName,
    make('p', 'rp-share-note', t('share.group.removeNotice')),
    button('share.group.create', () => {
      const name = groupName.value.trim();
      if (name) run(() => adapter.createGroup(name));
    }),
  );

  const privateNote = make('p', 'rp-share-note', t('share.visibility.privateDesc'));
  const sync = () => {
    privateNote.hidden = visibility.value !== 'private';
    usersPart.hidden = visibility.value !== 'users';
    groupPart.hidden = visibility.value !== 'group';
    codePart.hidden = visibility.value !== 'code';
    if (codePart.hidden) forget();
  };
  let saved = visibility.value;
  visibility.addEventListener('change', () => {
    const next = visibility.value as Visibility;
    run(async () => {
      try {
        await adapter.setVisibility(next);
        saved = next;
      } catch (err) {
        visibility.value = saved; // 서버가 거절하면 화면도 되돌린다
        throw err;
      } finally {
        sync();
      }
    });
  });
  sync();

  const option = (name: 'download' | 'index', key: ShareKey, initial: boolean) => {
    const input = make('input');
    input.type = 'checkbox';
    input.checked = initial;
    input.addEventListener('change', () => {
      const on = input.checked;
      run(async () => {
        try {
          await adapter.setOption(name, on);
        } catch (err) {
          input.checked = !on;
          throw err;
        }
      });
    });
    const l = make('label', 'rp-share-check');
    l.append(input, make('span', '', t(key)));
    return l;
  };

  const close = () => {
    el.hidden = true;
    forget();
  };
  el.addEventListener('click', (ev) => {
    if (ev.target === el) close();
  });
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') close();
  });
  box.append(
    make('h2', '', t('share.title')),
    labeled('share.visibility', visibility),
    privateNote,
    usersPart,
    groupPart,
    codePart,
    option('download', 'share.download.allow', true),
    make('p', 'rp-share-note', t('share.download.hideNotice')),
    option('index', 'share.index.allow', false),
    make('p', 'rp-share-note', t('share.notice.downloadedCopy')),
    status,
    button('share.done', close),
  );
  return {
    el,
    open() {
      el.hidden = false;
      visibility.focus();
    },
    close,
  };
}
