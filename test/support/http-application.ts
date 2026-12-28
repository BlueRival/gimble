import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { RouteSetup, StartApplication } from '../../src/testkit/route-checks.js';

/** What the application does wrong. Without any it is one that a correct check must pass. */
export interface Faults {
  readonly address?: (path: string, request: IncomingMessage) => string;
  readonly body?: (request: IncomingMessage) => Promise<Uint8Array>;
  readonly headers?: (given: Headers) => Readonly<Record<string, string>>;
  readonly findCaller?: (setup: RouteSetup) => RouteSetup['findCaller'];
  readonly errorStatus?: number;
}

const portOf = (address: AddressInfo | string | null) => (typeof address === 'object' ? address?.port : undefined);

function headersOf({ headersDistinct }: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, values = []] of Object.entries(headersDistinct)) {
    for (const value of values) headers.append(name, value);
  }
  return headers;
}

async function requestOf(request: IncomingMessage, { address, body }: Faults): Promise<Request> {
  const { method = '', url: path = '' } = request;
  const headers = headersOf(request);
  const url = address?.(path, request) ?? `http://localhost${path}`;
  if (method === 'GET') return new Request(url, { method, headers });
  return new Request(url, { method, headers, body: body ? await body(request) : request, duplex: 'half' });
}

async function answer(
  request: IncomingMessage,
  response: ServerResponse,
  given: { setup: RouteSetup; faults: Faults },
) {
  const { setup, faults } = given;
  const find = faults.findCaller?.(setup) ?? setup.findCaller;
  const [user] = request.headersDistinct['x-user'] ?? [];
  const answered = await setup.server.handle(await requestOf(request, faults), await find(user));
  response.statusCode = answered.status;
  if (faults.headers === undefined) response.setHeaders(answered.headers);
  else for (const [name, value] of Object.entries(faults.headers(answered.headers))) response.setHeader(name, value);
  response.end(new Uint8Array(await answered.arrayBuffer()));
}

/** An application on the HTTP server of Node.js, with no framework. */
export function httpApplication(faults: Faults = {}): StartApplication {
  return async (setup) => {
    const server = createServer((request, response) => {
      answer(request, response, { setup, faults }).catch(() => {
        response.statusCode = faults.errorStatus ?? 500;
        response.end();
      });
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const close = async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    };
    return { url: `http://127.0.0.1:${String(portOf(server.address()))}`, close };
  };
}
