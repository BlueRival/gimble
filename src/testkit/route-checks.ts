import { randomBytes } from 'node:crypto';
import { request, type IncomingHttpHeaders } from 'node:http';
import { buffer } from 'node:stream/consumers';
import type { Caller, Server } from '../index.js';

/** An application that a test started. */
export interface StartedApplication {
  /** Where it listens, such as `http://127.0.0.1:52100`. */
  readonly url: string;
  readonly close: () => Promise<void>;
}

/** What the application of a test is made of. */
export interface RouteSetup {
  readonly server: Pick<Server, 'handle'>;
  /** Says who the caller is. Call it with the header `x-user` of the request. */
  readonly findCaller: (user: string | undefined) => Promise<Caller | undefined>;
}

/** Starts an application of the web framework on a free port of this computer, with the routes under `/crm`. */
export type StartApplication = (setup: RouteSetup) => Promise<StartedApplication>;

/** One rule that every package for a web framework keeps. `run` rejects with what is wrong. */
export interface RouteCheck {
  readonly name: string;
  readonly run: (start: StartApplication) => Promise<void>;
}

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Uint8Array;
}

interface Answer {
  readonly status: number | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly body: Uint8Array;
}

/** Sends the path and the bytes as they are, which `fetch` would tidy first. */
async function send({ url }: StartedApplication, { method, path, headers = {}, body }: Sent): Promise<Answer> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const sent = request({ hostname, port, path, method, headers, agent: false });
    sent.on('error', reject).on('response', (answer) => {
      const { statusCode: status, headers: given } = answer;
      buffer(answer).then((bytes) => {
        resolve({ status, headers: given, body: bytes });
      }, reject);
    });
    sent.end(body);
  });
}

function must(holds: boolean, otherwise: string): void {
  if (!holds) throw new Error(otherwise);
}

/** What reached the server. */
interface Got {
  readonly method: string;
  readonly url: URL;
  readonly headers: Headers;
  readonly body: Uint8Array;
  readonly caller: Caller | undefined;
}

const caller: Caller = { user: 'user-1', group: 'customer-1' };
const findCaller = async (user: string | undefined) => Promise.resolve(user === caller.user ? caller : undefined);

/** Sends one request to an application whose server gives `answer`. Gives what arrived on both sides. */
async function pass(start: StartApplication, sent: Sent, answer = new Response(null)) {
  const got: Got[] = [];
  const handle = async (given: Request, who: Caller | undefined) => {
    const { method, headers } = given;
    const body = new Uint8Array(await given.arrayBuffer());
    got.push({ method, url: new URL(given.url), headers, body, caller: who });
    return answer;
  };
  const application = await start({ server: { handle }, findCaller });
  try {
    const back = await send(application, sent);
    const [first] = got;
    if (first === undefined) {
      throw new Error(`${sent.method} ${sent.path} did not reach the server. The answer was ${String(back.status)}.`);
    }
    return { got: first, back };
  } finally {
    await application.close();
  }
}

async function comesBack(start: StartApplication) {
  const path = '/crm/callback?state=a%20b&code=x%2By%3D&code=2';
  const location = 'https://app.example.com/settings?connection=c-1';
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  headers.append('set-cookie', 'a=1; Path=/');
  headers.append('set-cookie', 'b=2; Expires=Sat, 31 Jan 2026 09:00:00 GMT');
  const { got, back } = await pass(start, { method: 'GET', path }, new Response(null, { status: 303, headers }));
  must(got.method === 'GET', `A GET request arrived as ${got.method}.`);
  must(got.url.pathname + got.url.search === path, `${path} arrived as ${got.url.pathname}${got.url.search}.`);
  must(back.status === 303, `The status 303 was sent as ${String(back.status)}.`);
  must(back.headers.location === location, 'The header location was not sent as the server gave it.');
  must(back.headers['cache-control'] === 'no-store', 'The header cache-control was not sent as the server gave it.');
  must(back.headers['set-cookie']?.join('|') === headers.getSetCookie().join('|'), 'Two cookies were not sent as two.');
}

async function answersForm(start: StartApplication) {
  const body = Buffer.from('{ "apiKey" : "\u00e9" }');
  const headers = { 'content-type': 'application/json', origin: 'https://app.example.com' };
  const shown = { code: 'validation_failed', message: 'Caf\u00e9' };
  const sent = { method: 'POST', path: '/crm/setups/s-1', headers, body };
  const { got, back } = await pass(start, sent, Response.json(shown, { status: 422 }));
  must(body.equals(got.body), 'The answers to a form did not arrive as they were sent.');
  must(got.headers.get('origin') === headers.origin, 'The header origin did not arrive.');
  must(back.status === 422, `The status 422 was sent as ${String(back.status)}.`);
  must(back.headers['content-type'] === 'application/json', 'The content type was not sent as the server gave it.');
  must(Buffer.from(back.body).toString() === JSON.stringify(shown), 'The body was not sent as the server gave it.');
}

async function deletes(start: StartApplication) {
  const path = '/crm/connections/c-1?force=true';
  for (const headers of [{}, { 'content-type': 'application/json' }]) {
    const { got } = await pass(start, { method: 'DELETE', path, headers });
    must(got.method === 'DELETE', `A DELETE request arrived as ${got.method}.`);
    must(got.url.pathname + got.url.search === path, `${path} arrived as ${got.url.pathname}${got.url.search}.`);
    must(got.body.length === 0, 'A request without a body arrived with one.');
  }
}

/** Every byte, so that reading them as text or as JSON and writing them again changes them. */
const everyByte = Uint8Array.from({ length: 256 }, (_, index) => index);
const contentTypes = [
  'application/json',
  'application/json; charset=utf-8',
  'application/x-www-form-urlencoded',
  'multipart/form-data; boundary=x',
  'text/plain',
  'text/xml',
  'application/octet-stream',
  undefined,
];

async function keepsBytes(start: StartApplication) {
  for (const type of contentTypes) {
    const headers = { 'x-signature': 'abc=', ...(type === undefined ? {} : { 'content-type': type }) };
    const { got } = await pass(start, { method: 'POST', path: '/crm/changes', headers, body: everyByte });
    const named = type ?? 'no content type';
    must(
      Buffer.from(everyByte).equals(got.body),
      `The bytes of a body with ${named} did not arrive as they were sent.`,
    );
    must(got.headers.get('x-signature') === 'abc=', 'The header x-signature did not arrive.');
    must(
      got.headers.get('content-type') === (type ?? null),
      `The content type of a body with ${named} did not arrive.`,
    );
  }
}

/** More than the server takes, which reads it to refuse it. */
const large = 4 * 1_048_576;

async function passesLarge(start: StartApplication) {
  const body = randomBytes(large);
  const headers = { 'content-type': 'application/json' };
  const sent = { method: 'POST', path: '/crm/changes', headers, body };
  const { got, back } = await pass(start, sent, new Response('too large', { status: 413 }));
  must(body.equals(got.body), `A body of ${String(large)} bytes did not arrive. Leave its limit to the server.`);
  must(back.status === 413, `The status 413 was sent as ${String(back.status)}.`);
}

async function namesCaller(start: StartApplication) {
  const known = await pass(start, { method: 'GET', path: '/crm/connections', headers: { 'x-user': caller.user } });
  must(known.got.caller === caller, 'The server was not given the caller that findCaller gave.');
  const nobody = await pass(start, { method: 'GET', path: '/crm/connections' });
  must(nobody.got.caller === undefined, 'The server was given a caller although findCaller gave undefined.');
}

async function hidesHost(start: StartApplication) {
  const headers = { host: 'other.test', 'x-forwarded-host': 'other.test' };
  const { got } = await pass(start, { method: 'GET', path: '/crm/callback', headers });
  must(got.url.host !== 'other.test', 'The address was made from a header, which the sender chooses.');
}

async function failsOpenly(start: StartApplication) {
  const broken = async () => Promise.reject(new Error('Broken on purpose.'));
  let handled = false;
  const handle = async () => {
    handled = true;
    return Promise.resolve(new Response(null));
  };
  const setups: readonly RouteSetup[] = [
    { server: { handle }, findCaller: broken },
    { server: { handle: broken }, findCaller },
  ];
  for (const setup of setups) {
    const application = await start(setup);
    const { status } = await send(application, { method: 'GET', path: '/crm/connections' }).finally(application.close);
    must(status === 500, `An error did not go to the framework, which answers 500. The answer was ${String(status)}.`);
  }
  must(!handled, 'The server got a request although findCaller failed.');
}

/** The rules of a package that adds the routes of `createServer` to a web framework, each with a check for a test. */
export const routeChecks: readonly RouteCheck[] = [
  { name: 'passes on a browser that comes back, and sends it where the server says', run: comesBack },
  { name: 'passes on the answers to a form, and sends what the server says of them', run: answersForm },
  { name: 'passes on the end of a connection', run: deletes },
  { name: 'keeps every byte that a CRM signed, whatever the content type', run: keepsBytes },
  { name: 'leaves the limit of a body to the server', run: passesLarge },
  { name: 'says who the caller is, or that it is nobody', run: namesCaller },
  { name: 'never takes the host from the request', run: hidesHost },
  { name: 'gives an error to the framework', run: failsOpenly },
];
