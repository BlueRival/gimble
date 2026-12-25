// Text between plain and HTML, for the CRMs that keep a body as HTML.

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;' } as const;
const characters: ReadonlyMap<string, string> = new Map(
  Object.entries({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }),
);
/** The tags after which a new line starts. */
const lineEnds: ReadonlySet<string> = new Set(['br', '/p', '/div', '/li', '/tr', '/h1', '/h2', '/h3', '/h4']);
const lastCharacter = 0x10_ffff;

/** Plain text as HTML that shows the same text. */
export function textToHtml(plain: string): string {
  const escaped = Object.entries(escapes).reduce((done, [character, name]) => done.replaceAll(character, name), plain);
  return escaped.replaceAll('\r\n', '<br>').replaceAll('\n', '<br>');
}

/** The character of a reference such as `&lt;` or `&#39;`, or the text itself when it is not one. */
function decoded(whole: string, name: string): string {
  if (!name.startsWith('#')) return characters.get(name) ?? whole;
  const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return Number.isInteger(code) && code <= lastCharacter ? String.fromCodePoint(code) : whole;
}

/** A tag or a comment from after its `<`: the name of a tag with its slash, such as `br` or `/p`, then the rest. */
const tag = /^(?:(\/?[a-z]\w*)(?!\w)|!--)[^>]*>/i;

/** What is left of the text after a `<`: a new line where the tag ends one, and what follows the tag. */
function afterTag(part: string): string {
  const [whole, name = ''] = tag.exec(part) ?? [];
  if (whole === undefined) return `<${part}`;
  return `${lineEnds.has(name.toLowerCase()) ? '\n' : ''}${part.slice(whole.length)}`;
}

/** HTML as plain text: the tags taken out, a new line where a block ends, and the characters decoded. */
export function htmlToText(html: string): string {
  const [first = '', ...rest] = html.split('<');
  const plain = [first, ...rest.map(afterTag)].join('');
  return plain.replaceAll(/&(#?\w+);/g, decoded).trimEnd();
}

/** The unified body of a record whose CRM keeps `html`: the plain text of it when it has any, and the HTML as it is. */
export function bodyOf(html: string | undefined): { readonly body?: string; readonly bodyHtml?: string } {
  if (html === undefined) return {};
  const body = htmlToText(html);
  return { ...(body === '' ? {} : { body }), bodyHtml: html };
}
