import type { HttpBody, HttpRequest, PlainBody } from '../contract/http.js';
import type { Credentials } from '../model/connection.js';

/** The parts that put credentials on a request. */
export interface Signature {
  readonly headers?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  /** What to send in place of a body that holds the credentials. */
  readonly body?: PlainBody;
}

/** The body of a request once the credentials are in it, when it is one that holds them. */
export function signedBody(body: HttpBody | undefined, credentials: Credentials): Pick<Signature, 'body'> {
  if (body?.kind !== 'signed') return {};
  return { body: { kind: 'text', value: body.value(credentials), contentType: body.contentType } };
}

export function basicSignature(user: string, password: string): Signature {
  return { headers: { authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` } };
}

function encodeBody(body: PlainBody): { readonly contentType: string; readonly text: string } {
  switch (body.kind) {
    case 'json':
      return { contentType: 'application/json', text: JSON.stringify(body.value) };
    case 'form':
      return { contentType: 'application/x-www-form-urlencoded', text: new URLSearchParams(body.value).toString() };
    case 'text':
      return { contentType: body.contentType, text: body.value };
    default:
      return body satisfies never;
  }
}

function encodedBody(body: HttpBody | undefined, signature: Signature) {
  const plain = body?.kind === 'signed' ? signature.body : body;
  return plain === undefined ? undefined : encodeBody(plain);
}

/** Builds what `fetch` needs. The credentials win over headers and query parameters of the same name. */
export function buildRequest(
  { method, headers, query, body }: HttpRequest,
  address: URL,
  signature: Signature,
): { readonly url: string; readonly init: RequestInit } {
  const url = new URL(address);
  for (const [name, value] of Object.entries({ ...query, ...signature.query })) url.searchParams.set(name, value);
  const encoded = encodedBody(body, signature);
  const allHeaders = new Headers(encoded === undefined ? {} : { 'content-type': encoded.contentType });
  for (const part of [headers, signature.headers]) {
    for (const [name, value] of Object.entries(part ?? {})) allHeaders.set(name, value);
  }
  return {
    url: url.href,
    init: {
      method,
      headers: allHeaders,
      redirect: 'manual',
      ...(encoded === undefined ? {} : { body: encoded.text }),
    },
  };
}
