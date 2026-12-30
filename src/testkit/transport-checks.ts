import { request, type IncomingHttpHeaders } from 'node:http';
import type { Next, Returned, Started, Transport, TransportOptions, UserId } from '../index.js';

/** What the application of a test is made of. The options go to the transport as they are. */
export interface TransportSetup extends Pick<TransportOptions<object, object>, 'publicUrl' | 'subpath'> {
  /** Says who the user is. Call it from the option `userId` with the header `x-user` of the request. */
  readonly userId: (header: string | undefined) => Promise<UserId | undefined>;
}

/** An application of the web framework with a transport. Nothing is started yet. */
export interface StartedApplication {
  readonly transport: Transport;
  /** Listens on a free port of this computer, and gives the address, such as `http://127.0.0.1:52100`. */
  readonly listen: () => Promise<string>;
  readonly close: () => Promise<void>;
}

/** Makes an application of the web framework whose transport has the options of `setup`. */
export type StartApplication = (setup: TransportSetup) => Promise<StartedApplication>;

/** One rule that every transport keeps. `run` rejects with what is wrong. */
export interface TransportCheck {
  readonly name: string;
  readonly run: (start: StartApplication) => Promise<void>;
}

interface Answer {
  readonly status: number | undefined;
  readonly headers: IncomingHttpHeaders;
}

interface Sent {
  readonly path: string;
  readonly method?: string;
  readonly user?: string;
}

/** Sends the path as it is, and does not follow a redirect. */
async function send(address: string, { path, method = 'GET', user }: Sent): Promise<Answer> {
  const { hostname, port } = new URL(address);
  // The sender chooses the host, so no address may be made from it.
  const headers = { host: 'other.test', ...(user === undefined ? {} : { 'x-user': user }) };
  return new Promise((resolve, reject) => {
    const sent = request({ hostname, port, path, method, headers, agent: false });
    sent.on('error', reject).on('response', (answer) => {
      answer.resume().on('end', () => {
        resolve({ status: answer.statusCode, headers: answer.headers });
      });
    });
    sent.end();
  });
}

function must(holds: boolean, otherwise: string): asserts holds {
  if (!holds) throw new Error(otherwise);
}

const publicUrl = 'https://app.example.com/api/crm';
const connector = 'example-crm';
const id = '0197a3c0-0000-7000-8000-000000000001';
const users: Readonly<Record<string, UserId>> = { 'user-1': 'user-1', '42': 42 };
const userId: TransportSetup['userId'] = async (header = '') => Promise.resolve(users[header]);

/** What reached the core. */
interface Arrivals {
  readonly started: Started[];
  readonly returned: Returned[];
}

interface Running extends Arrivals {
  readonly transport: Transport;
  /** The path at which the application gets an address of the transport. */
  readonly pathOf: (url: string) => string;
  readonly send: (sent: Sent) => Promise<Answer>;
}

interface Trial extends Partial<TransportSetup> {
  /** What the core answers. */
  readonly next?: Next | (() => Promise<Next>);
}

const goOn: Next = { url: 'https://login.example.com/authorize', add: {} };

/** Runs `use` with an application whose transport is started, with functions that note what arrives. */
async function trial(start: StartApplication, given: Trial, use: (running: Running) => Promise<void>): Promise<void> {
  const { next = goOn, ...setup } = given;
  const { subpath = null } = setup;
  const application = await start({ publicUrl, userId, ...setup, subpath });
  const { transport } = application;
  const arrivals: Arrivals = { started: [], returned: [] };
  const answer = async () => (typeof next === 'function' ? next() : Promise.resolve(next));
  transport.onSignInStarted(async (arrival) => {
    arrivals.started.push(arrival);
    return answer();
  });
  transport.onSignInReturned(async (arrival) => {
    arrivals.returned.push(arrival);
    return answer();
  });
  try {
    await transport.start();
    const address = await application.listen();
    const pathOf = (url: string) => {
      const { pathname } = new URL(url);
      return subpath === null ? pathname : subpath + pathname.slice(new URL(publicUrl).pathname.length);
    };
    await use({ ...arrivals, transport, pathOf, send: async (sent) => send(address, sent) });
    await transport.stop();
  } finally {
    await application.close();
  }
}

const isRedirect = ({ status }: Answer) => status === 302 || status === 303;

async function startsSignIn(start: StartApplication) {
  const url = 'https://login.example.com/authorize?scope=a%20b&state=x%2By';
  await trial(start, { next: { url, add: {} } }, async ({ transport, pathOf, send: get, started }) => {
    const back = await get({ path: pathOf(transport.signInUrl(connector, id)), user: 'user-1' });
    const [got] = started;
    must(got !== undefined, `The address of signInUrl did not reach the core. The answer was ${String(back.status)}.`);
    must(got.connector === connector && got.id === id, 'The core did not get the connector and the id.');
    must(got.userId === 'user-1', 'The core did not get the user that the option userId gave.');
    must(isRedirect(back), `The browser got the status ${String(back.status)} in place of 302 or 303.`);
    must(back.headers.location === url, 'The browser was not sent to the address as the core gave it.');
    must(back.headers['cache-control'] === 'no-store', 'The redirect has no header cache-control: no-store.');
  });
}

async function returns(start: StartApplication) {
  await trial(start, {}, async ({ transport, pathOf, send: get, returned }) => {
    const path = `${pathOf(transport.returnUrl(connector))}?state=a%20b.c&code=x%2By%3D&empty=`;
    const back = await get({ path, user: 'user-1' });
    const [got] = returned;
    must(got !== undefined, `The address of returnUrl did not reach the core. The answer was ${String(back.status)}.`);
    must(got.connector === connector && got.userId === 'user-1', 'The core did not get the connector and the user.');
    const { state, code, empty } = got.values;
    must(state === 'a b.c' && code === 'x+y=' && empty === '', 'The core did not get the query parameters, decoded.');
    must(isRedirect(back), `The browser got the status ${String(back.status)} in place of 302 or 303.`);
  });
}

async function addsValues(start: StartApplication) {
  const next = { url: 'https://app.example.com/done?tab=2#crm', add: { connectionId: id, error: 'a&b' } };
  await trial(start, { next }, async ({ transport, pathOf, send: get }) => {
    const { headers } = await get({ path: pathOf(transport.returnUrl(connector)) });
    const { origin, pathname, searchParams, hash } = new URL(headers.location ?? 'https://none.test');
    must(`${origin}${pathname}` === 'https://app.example.com/done', 'The browser was sent to another page.');
    must(searchParams.get('tab') === '2' && hash === '#crm', 'The address lost its own query or its fragment.');
    const isAdded = searchParams.get('connectionId') === id && searchParams.get('error') === 'a&b';
    must(isAdded, 'The values of add are not query parameters of the address.');
  });
}

async function refuses(start: StartApplication) {
  await trial(start, { next: { refused: true } }, async ({ transport, pathOf, send: get }) => {
    for (const url of [transport.signInUrl(connector, id), transport.returnUrl(connector)]) {
      const { status } = await get({ path: pathOf(url) });
      must(status === 404, `A refused request got the status ${String(status)} in place of 404.`);
    }
  });
}

async function namesUser(start: StartApplication) {
  await trial(start, {}, async ({ transport, pathOf, send: get, started }) => {
    const path = pathOf(transport.signInUrl(connector, id));
    await get({ path });
    await get({ path, user: '42' });
    const [nobody, numbered] = started;
    must(nobody !== undefined && nobody.userId === undefined, 'The core got a user although userId gave undefined.');
    must(numbered?.userId === 42, 'A user id that is a number did not reach the core as a number.');
  });
}

async function buildsAddresses(start: StartApplication) {
  await trial(start, {}, async ({ transport }) => {
    const urls = [
      transport.signInUrl(connector, id),
      transport.signInUrl(connector, 'other'),
      transport.signInUrl('other-crm', id),
      transport.returnUrl(connector),
      transport.returnUrl('other-crm'),
    ];
    must(
      urls.every((url) => url.startsWith(`${publicUrl}/`)),
      'An address is not under publicUrl.',
    );
    must(new Set(urls).size === urls.length, 'Two connectors, two ids or the two routes have the same address.');
    must(transport.returnUrl(connector) === urls[3], 'returnUrl does not always give the same address.');
    return Promise.resolve();
  });
}

async function followsSubpath(start: StartApplication) {
  for (const subpath of ['', '/inner']) {
    await trial(start, { subpath }, async ({ transport, pathOf, send: get, started }) => {
      const url = transport.signInUrl(connector, id);
      must(url.startsWith(`${publicUrl}/`), 'The option subpath changed an address that a browser sees.');
      await get({ path: pathOf(url) });
      must(started.length === 1, `The routes are not under the subpath "${subpath}".`);
    });
  }
}

async function takesGetOnly(start: StartApplication) {
  await trial(start, {}, async ({ transport, pathOf, send: get, started, returned }) => {
    for (const method of ['HEAD', 'POST']) {
      await get({ path: pathOf(transport.signInUrl(connector, id)), method });
      await get({ path: pathOf(transport.returnUrl(connector)), method });
    }
    must(started.length + returned.length === 0, 'A request that is not a GET reached the core and used up a sign-in.');
  });
}

async function failsOpenly(start: StartApplication) {
  const broken = async () => Promise.reject(new Error('Broken on purpose.'));
  const isAnswered = async ({ transport, pathOf, send: get }: Running) => {
    const { status } = await get({ path: pathOf(transport.signInUrl(connector, id)) });
    must(status === 500, `An error did not go to the framework, which answers 500. The answer was ${String(status)}.`);
  };
  await trial(start, { next: broken }, isAnswered);
  await trial(start, { userId: broken }, async (running) => {
    await isAnswered(running);
    must(running.started.length === 0, 'The core got a request although userId failed.');
  });
}

async function takesOneFunction(start: StartApplication) {
  await trial(start, {}, async ({ transport }) => {
    const second = async () => Promise.resolve(goOn);
    for (const register of [transport.onSignInStarted, transport.onSignInReturned]) {
      let isRefused = false;
      try {
        register(second);
      } catch {
        isRefused = true;
      }
      must(isRefused, 'A second function for the same event was not refused.');
    }
    return Promise.resolve();
  });
}

async function stops(start: StartApplication) {
  await trial(start, {}, async ({ transport, pathOf, send: get, started }) => {
    await transport.stop();
    const { status } = await get({ path: pathOf(transport.signInUrl(connector, id)) });
    must(started.length === 0, 'A request reached the core after stop().');
    must(status !== undefined && status >= 400, `After stop() a request got the status ${String(status)}.`);
    await transport.start();
  });
}

/** The rules of `Transport`, each with a check to run in a test of its own. */
export const transportChecks: readonly TransportCheck[] = [
  { name: 'passes on a browser that starts a sign-in, and sends it to the CRM', run: startsSignIn },
  { name: 'passes on what the CRM put in the address', run: returns },
  { name: 'adds the values of the core to the address', run: addsValues },
  { name: 'answers 404 when the core refuses', run: refuses },
  { name: 'says who the user is, or that nobody is signed in', run: namesUser },
  { name: 'makes every address from publicUrl', run: buildsAddresses },
  { name: 'listens under the subpath when there is one', run: followsSubpath },
  { name: 'passes on nothing but a GET', run: takesGetOnly },
  { name: 'gives an error to the framework', run: failsOpenly },
  { name: 'takes one function for each event', run: takesOneFunction },
  { name: 'passes on nothing after stop', run: stops },
];
