import {
  DocImportSecurityError,
  resolveLimits,
  type DocImportLimits,
  type ExternalRelationshipNote,
} from './types';

const ENCODER = new TextEncoder();

/** S-5: DTD · 외부/내부 엔터티 선언(XXE · Billion Laughs) 대소문자 무관 사전 차단 */
const FORBIDDEN_DTD_RE = /<![ \t\r\n]*(DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i;

const SAFE_EXTERNAL_SCHEME_RE = /^(https?:\/\/|mailto:)/i;

// 0145-2 (1066 §6-1 ②㉢): 프로토타입 없는 고정 표. `&constructor;`·`&__proto__;` 같은 이름이 Object.prototype에서 값을 끌어오지 않게 한다.
const PREDEFINED_XML_ENTITIES: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, string>, {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
  }),
);

export interface XmlElement {
  /** 전체 태그명 (예: hp:p, a:t) */
  name: string;
  /** 네임스페이스 접두사를 제외한 로컬명 (예: p, t) */
  localName: string;
  attrs: Record<string, string>;
  children: Array<XmlElement | string>;
}

function localTagName(qname: string): string {
  const idx = qname.indexOf(':');
  return idx === -1 ? qname : qname.slice(idx + 1);
}

/**
 * S-5: 표준 5대 XML 엔터티와 수치 문자 참조만 디코딩하고, 사용자 정의 엔터티(&xxe;)가 등장하면 즉시 거부한다.
 */
export function decodeStrictXmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  let pos = 0;
  let out = '';
  while (pos < text.length) {
    const amp = text.indexOf('&', pos);
    if (amp === -1) {
      out += text.slice(pos);
      break;
    }
    out += text.slice(pos, amp);
    const semi = text.indexOf(';', amp + 1);
    if (semi === -1 || semi - amp > 16) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
    const token = text.slice(amp + 1, semi);
    if (token.startsWith('#x') || token.startsWith('#X')) {
      const hex = token.slice(2);
      if (!/^[0-9a-fA-F]+$/.test(hex)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      const cp = Number.parseInt(hex, 16);
      if (cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      out += String.fromCodePoint(cp);
    } else if (token.startsWith('#')) {
      const dec = token.slice(1);
      if (!/^\d+$/.test(dec)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      const cp = Number.parseInt(dec, 10);
      if (cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      out += String.fromCodePoint(cp);
    } else if (Object.prototype.hasOwnProperty.call(PREDEFINED_XML_ENTITIES, token)) {
      out += PREDEFINED_XML_ENTITIES[token];
    } else {
      // S-5: 미선언·외부 엔터티 참조 즉시 거부
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
    pos = semi + 1;
  }
  return out;
}

// 0145 (1055 §4-1 ②): 속성 맵은 프로토타입 없는 객체. 프로토타입 오염 이름은 거부.
const FORBIDDEN_ATTR_NAMES: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function parseStrictXmlAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null) as Record<string, string>;
  let i = 0;
  const len = rawAttrs.length;

  while (i < len) {
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    if (i >= len) break;

    const nameStart = i;
    while (i < len && /[A-Za-z0-9_.:-]/.test(rawAttrs[i])) i++;
    if (i === nameStart) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
    const name = rawAttrs.slice(nameStart, i);
    if (FORBIDDEN_ATTR_NAMES.has(name) || Object.prototype.hasOwnProperty.call(attrs, name)) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }

    while (i < len && /\s/.test(rawAttrs[i])) i++;
    if (i >= len || rawAttrs[i] !== '=') {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
    i++; // '='
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    if (i >= len || (rawAttrs[i] !== '"' && rawAttrs[i] !== "'")) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
    const quote = rawAttrs[i];
    i++;
    const valStart = i;
    while (i < len && rawAttrs[i] !== quote) {
      if (rawAttrs[i] === '<') {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      i++;
    }
    if (i >= len) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
    attrs[name] = decodeStrictXmlEntities(rawAttrs.slice(valStart, i));
    i++; // closing quote
  }

  return attrs;
}

/**
 * 187-클로드B S-5 · S-6:
 * 1) <!DOCTYPE / <!ENTITY 사전 거부
 * 2) 브라우저 DOMParser('application/xml') parsererror 검사 (존재 시)
 * 3) 결정론적 엄격 XML 트리 파서로 태그 정합성·중첩 깊이(≤256)·노드 수(≤50,000)·파트 크기(≤10 MB) 강제
 */
export function parseGuardedXml(
  rawXml: string,
  limitOverrides?: Partial<DocImportLimits>,
): XmlElement {
  const limits = resolveLimits(limitOverrides);
  const xml = rawXml.startsWith('\uFEFF') ? rawXml.slice(1) : rawXml;

  if (!xml.trim()) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
  }
  if (ENCODER.encode(xml).byteLength > limits.maxXmlPartBytes) {
    throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-6');
  }

  // S-5: DTD / ENTITY 선언 즉시 차단
  if (FORBIDDEN_DTD_RE.test(xml)) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
  }

  // S-5: 브라우저 환경에서는 DOMParser(application/xml) 교차 검증을 함께 수행
  if (typeof DOMParser === 'function') {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (
      doc.getElementsByTagName('parsererror').length > 0 ||
      (typeof doc.getElementsByTagNameNS === 'function' &&
        doc.getElementsByTagNameNS('*', 'parsererror').length > 0)
    ) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }
  }

  const stack: XmlElement[] = [];
  let rootElement: XmlElement | null = null;
  let nodeCount = 0;
  let pos = 0;
  const len = xml.length;

  while (pos < len) {
    const lt = xml.indexOf('<', pos);
    if (lt === -1) {
      const trailing = xml.slice(pos);
      if (trailing.trim().length > 0) {
        if (stack.length === 0) {
          throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
        }
        stack[stack.length - 1].children.push(decodeStrictXmlEntities(trailing));
      }
      break;
    }

    if (lt > pos) {
      const textChunk = xml.slice(pos, lt);
      if (stack.length === 0) {
        if (textChunk.trim().length > 0) {
          throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
        }
      } else {
        stack[stack.length - 1].children.push(decodeStrictXmlEntities(textChunk));
      }
    }

    if (xml.startsWith('<!--', lt)) {
      const endComment = xml.indexOf('-->', lt + 4);
      if (endComment === -1) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      pos = endComment + 3;
      continue;
    }

    if (xml.startsWith('<![CDATA[', lt)) {
      if (stack.length === 0) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      const endCdata = xml.indexOf(']]>', lt + 9);
      if (endCdata === -1) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      stack[stack.length - 1].children.push(xml.slice(lt + 9, endCdata));
      pos = endCdata + 3;
      continue;
    }

    if (xml.startsWith('<?', lt)) {
      const endPi = xml.indexOf('?>', lt + 2);
      if (endPi === -1) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      pos = endPi + 2;
      continue;
    }

    if (xml.startsWith('<!', lt)) {
      // S-5: 기타 모든 <! 선언(DOCTYPE/ENTITY 등) 거부
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }

    // 따옴표 내부의 '>'를 건너뛰며 태그 종료 위치 탐색
    let gt = lt + 1;
    let inQuote: '"' | "'" | null = null;
    while (gt < len) {
      const ch = xml[gt];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === '>') {
        break;
      } else if (ch === '<') {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      gt++;
    }
    if (gt >= len) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }

    const inside = xml.slice(lt + 1, gt).trim();
    if (!inside) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }

    if (inside.startsWith('/')) {
      const closeName = inside.slice(1).trim();
      if (stack.length === 0 || stack[stack.length - 1].name !== closeName) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
      stack.pop();
      pos = gt + 1;
      continue;
    }

    if (rootElement !== null && stack.length === 0) {
      // 다중 루트 요소 거부
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }

    const selfClosing = inside.endsWith('/');
    const tagBody = selfClosing ? inside.slice(0, -1).trim() : inside;
    const nameMatch = tagBody.match(/^([A-Za-z_][A-Za-z0-9_.:-]*)([\s\S]*)$/);
    if (!nameMatch) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
    }

    const tagName = nameMatch[1];
    const attrPart = nameMatch[2] ?? '';
    const attrs = parseStrictXmlAttributes(attrPart);

    nodeCount += 1;
    if (nodeCount > limits.maxXmlNodes) {
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-6');
    }

    const nextDepth = stack.length + 1;
    if (nextDepth > limits.maxXmlDepth) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-6');
    }

    const elem: XmlElement = {
      name: tagName,
      localName: localTagName(tagName),
      attrs,
      children: [],
    };

    if (stack.length === 0) {
      rootElement = elem;
    } else {
      stack[stack.length - 1].children.push(elem);
    }

    if (!selfClosing) {
      stack.push(elem);
    }
    pos = gt + 1;
  }

  if (!rootElement || stack.length !== 0) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
  }

  return rootElement;
}

export function findChildrenByLocalName(parent: XmlElement, local: string): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of parent.children) {
    if (typeof child !== 'string' && child.localName === local) {
      out.push(child);
    }
  }
  return out;
}

export function collectDescendantsByLocalName(parent: XmlElement, local: string): XmlElement[] {
  const out: XmlElement[] = [];
  const visit = (el: XmlElement) => {
    for (const child of el.children) {
      if (typeof child === 'string') continue;
      if (child.localName === local) out.push(child);
      visit(child);
    }
  };
  visit(parent);
  return out;
}

export function collectXmlText(el: XmlElement): string {
  let out = '';
  for (const child of el.children) {
    if (typeof child === 'string') {
      out += child;
    } else if (child.localName === 'lineBreak' || child.localName === 'br') {
      out += '\n';
    } else if (child.localName === 'tab') {
      out += '  ';
    } else {
      out += collectXmlText(child);
    }
  }
  return out;
}

/**
 * S-8: .rels 파트에서 TargetMode="External" 관계를 검사하되 자동 네트워크 요청은 절대 수행하지 않으며,
 * 안전한 http(s)/mailto 주소만 평문 참조 문자열로 보관하고 file:/javascript:/UNC 경로는 제거한다.
 */
export function inspectExternalRelsXml(
  relsXml: string,
  limits?: Partial<DocImportLimits>,
): Map<string, ExternalRelationshipNote> {
  const root = parseGuardedXml(relsXml, limits);
  const externalMap = new Map<string, ExternalRelationshipNote>();

  for (const rel of collectDescendantsByLocalName(root, 'Relationship')) {
    const mode = (rel.attrs['TargetMode'] ?? '').trim();
    if (mode.toLowerCase() !== 'external') continue;
    const id = (rel.attrs['Id'] ?? '').trim();
    const type = (rel.attrs['Type'] ?? '').trim();
    const target = (rel.attrs['Target'] ?? '').trim();
    if (!id) continue;

    const safeTargetText = SAFE_EXTERNAL_SCHEME_RE.test(target) ? target : '[외부 참조 생략]';
    externalMap.set(id, { id, type, safeTargetText });
  }

  return externalMap;
}
