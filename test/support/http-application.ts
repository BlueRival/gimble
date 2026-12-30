import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Next, Returned, Started, Transport, UserId } from '../../src/index.js';
import type { StartApplication, TransportSetup } from '../../src/testkit/transport-checks.js';

/** What the application does wrong. Without any it is one that a correct check must pass. */
export interface Faults {
  /** Replaces parts of the transport. */
  readonly transport?: (transport: Transport) => Partial<Transport>;
  /** Changes what the core is told. */
  readonly user?: (user: UserId | undefined) => UserId | undefined;
  readonly values?: (query: string) => Readonly<Record<string, string>>;
  /** Changes what the browser is told. */
  readonly location?: (next: { readonly url: string; readonly add: Readonly<Record<string, string>> }) => string;
  readonly cacheControl?: string;
  readonly refusedStatus?: number;
  readonly errorStatus?: number;
  readonly methods?: readonly string[];
  readonly ignoresSubpath?: boolean;
  readonly goesOnAfterStop?: boolean;
}

function locationOf({ url, add }: { readonly url: string; readonly add: Readonly<Record<string, string>> }): string {
  if (Object.keys(add).length === 0) return url;
  const address = new URL(url);
  for (const [name, value] of Object.entries(add)) address.searchParams.append(name, value);
  return address.href;
}

function send(response: ServerResponse, next: Next, faults: Faults): void {
  if ('refused' in next) {
    response.statusCode = faults.refusedStatus ?? 404;
  } else {
    response.statusCode = 302;
    response.setHeader('location', (faults.location ?? locationOf)(next));
    response.setHeader('cache-control', faults.cacheControl ?? 'no-store');
  }
  response.end();
}

const valuesOf = (query: string) => Object.fromEntries(new URLSearchParams(query));

/** A transport on the HTTP server of Node.js, with no framework. */
function httpTransport({ publicUrl, subpath = null, userId }: TransportSetup, faults: Faults) {
  const handlers: { started?: (arrival: Started) => Promise<Next>; returned?: (arrival: Returned) => Promise<Next> } =
    {};
  const base = subpath === null || faults.ignoresSubpath === true ? new URL(publicUrl).pathname : subpath;
  const { values = valuesOf } = faults;
  let isOn = false;
  const transport: Transport = {
    start: async () => {
      isOn = true;
      return Promise.resolve();
    },
    stop: async () => {
      isOn = faults.goesOnAfterStop ?? false;
      return Promise.resolve();
    },
    signInUrl: (connector, id) => `${publicUrl}/${connector}/sign-in/${id}`,
    returnUrl: (connector) => `${publicUrl}/${connector}/return`,
    onSignInStarted: (handler) => {
      if (handlers.started !== undefined) throw new Error('This event has a function already.');
      handlers.started = handler;
    },
    onSignInReturned: (handler) => {
      if (handlers.returned !== undefined) throw new Error('This event has a function already.');
      handlers.returned = handler;
    },
  };

  /** The parts of the path after the base. None when this request is not for the transport. */
  const partsOf = ({ method = '' }: IncomingMessage, path: string): readonly string[] => {
    const isOurs = isOn && (faults.methods ?? ['GET']).includes(method) && path.startsWith(`${base}/`);
    return isOurs ? path.slice(base.length + 1).split('/') : [];
  };
  const userOf = async ({ headersDistinct }: IncomingMessage) => {
    const user = await userId(headersDistinct['x-user']?.[0]);
    return faults.user === undefined ? user : faults.user(user);
  };
  const arrive = async (request: IncomingMessage): Promise<Next> => {
    const { pathname, search } = new URL(request.url ?? '', 'http://localhost');
    const [connector = '', route, id = ''] = partsOf(request, pathname);
    const { started, returned } = handlers;
    if (route === 'sign-in' && started) return started({ connector, id, userId: await userOf(request) });
    if (route !== 'return' || !returned) return { refused: true };
    return returned({ connector, userId: await userOf(request), values: values(search.slice(1)) });
  };
  return { transport: { ...transport, ...faults.transport?.(transport) }, arrive };
}

/** An application on the HTTP server of Node.js, with a transport. */
export function httpApplication(faults: Faults = {}): StartApplication {
  return async (setup) => {
    const { transport, arrive } = httpTransport(setup, faults);
    const server = createServer((request, response) => {
      arrive(request).then(
        (next) => {
          send(response, next, faults);
        },
        () => {
          response.statusCode = faults.errorStatus ?? 500;
          response.end();
        },
      );
    });
    const listen = async () => {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      return `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : '')}`;
    };
    const close = async () => {
      if (!server.listening) return;
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    };
    return Promise.resolve({ transport, listen, close });
  };
}
