const ALLOWED_TAGS = new Set([
  'p',
  'div',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'h4',
  'span',
  'font',
  'blockquote',
]);

const DROP_WITH_CHILDREN = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'textarea',
  'title',
]);

const SAFE_COLOR_REGEX =
  /^(#[0-9a-fA-F]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-zA-Z]{3,20})$/;

const SAFE_ALIGN_VALUES = new Set(['left', 'center', 'right', 'justify']);

function sanitizeStyleString(rawStyle: string, fallbackAlign?: string | null): string {
  const parts: string[] = [];
  let hasAlign = false;

  if (rawStyle) {
    const declarations = rawStyle.split(';');
    for (const decl of declarations) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx === -1) continue;
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      const val = decl.slice(colonIdx + 1).trim();
      if (!val || /url\(|expression|javascript:|@import/i.test(val)) continue;

      if (prop === 'color' && SAFE_COLOR_REGEX.test(val)) {
        parts.push(`color: ${val}`);
      } else if (prop === 'text-align' && SAFE_ALIGN_VALUES.has(val.toLowerCase())) {
        parts.push(`text-align: ${val.toLowerCase()}`);
        hasAlign = true;
      } else if (prop === 'font-weight' && /^(bold|600|700|normal)$/i.test(val)) {
        parts.push(`font-weight: ${val.toLowerCase()}`);
      }
    }
  }

  if (!hasAlign && fallbackAlign && SAFE_ALIGN_VALUES.has(fallbackAlign.toLowerCase())) {
    parts.push(`text-align: ${fallbackAlign.toLowerCase()}`);
  }

  return parts.join('; ');
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  let tag = el.tagName.toLowerCase();

  if (DROP_WITH_CHILDREN.has(tag)) {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const fragment = doc.createDocumentFragment();
    Array.from(el.childNodes).forEach((child) => {
      const cleanedChild = sanitizeNode(child, doc);
      if (cleanedChild) fragment.appendChild(cleanedChild);
    });
    return fragment;
  }

  let fontColorAttr: string | null = null;
  if (tag === 'font') {
    fontColorAttr = el.getAttribute('color');
    tag = 'span';
  }

  const cleanEl = doc.createElement(tag);
  const rawStyle = el.getAttribute('style') || '';
  const alignAttr = el.getAttribute('align');
  const combinedStyle = sanitizeStyleString(
    fontColorAttr && SAFE_COLOR_REGEX.test(fontColorAttr.trim())
      ? `${rawStyle}; color: ${fontColorAttr.trim()}`
      : rawStyle,
    alignAttr
  );

  if (combinedStyle) {
    cleanEl.setAttribute('style', combinedStyle);
  }

  Array.from(el.childNodes).forEach((child) => {
    const cleanedChild = sanitizeNode(child, doc);
    if (cleanedChild) cleanEl.appendChild(cleanedChild);
  });

  return cleanEl;
}

export function sanitizePolicyHtml(rawHtml: string): string {
  const input = (rawHtml || '').trim();
  if (!input) return '';

  if (typeof DOMParser === 'undefined') {
    return input
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }

  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(input, 'text/html');
    const container = parsed.createElement('div');
    Array.from(parsed.body.childNodes).forEach((child) => {
      const cleaned = sanitizeNode(child, parsed);
      if (cleaned) container.appendChild(cleaned);
    });
    return container.innerHTML;
  } catch {
    return '';
  }
}
