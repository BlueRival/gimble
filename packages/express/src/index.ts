// Written from https://expressjs.com/en/5x/api.html (Request, Response, middleware) and
// https://nodejs.org/api/http.html#class-httpincomingmessage.
import { UsageError } from '@gimble/server';
import type { App, Caller } from '@gimble/server/app';
import type { Request as ExpressRequest, RequestHandler, Response as ExpressResponse } from 'express';

/** Says who is signed in to the application, or undefined for nobody. */
export type FindCaller = (request: ExpressRequest) => Caller | undefined | Promise<Caller | undefined>;

/** The bytes of the body. A CRM signs them, so a body that was parsed cannot be used. */
function bodyOf(request: ExpressRequest) {
  if (request.body instanceof Uint8Array) return new Uint8Array(request.body);
  if (request.readableDidRead) {
    throw new UsageError('The body of the request was read already. Add these routes before express.json().');
  }
  return request;
}

/** The request as `handle` takes it, which reads the path and the query of the address and never the host. */
function toRequest(request: ExpressRequest): Request {
  const { method, originalUrl } = request;
  const headers = new Headers();
  for (const [name, values = []] of Object.entries(request.headersDistinct)) {
    for (const value of values) headers.append(name, value);
  }
  const body = method === 'GET' || method === 'HEAD' ? {} : { body: bodyOf(request), duplex: 'half' as const };
  return new Request(`http://localhost${originalUrl}`, { method, headers, ...body });
}

async function send(answer: Response, response: ExpressResponse): Promise<void> {
  response.status(answer.status).setHeaders(answer.headers);
  response.end(new Uint8Array(await answer.arrayBuffer()));
}

/**
 * The routes of `createApp`, to mount at the path of its `publicUrl`. Add them before `express.json()` and other body
 * parsers. An error goes to the error handler of the server.
 */
export function routes(app: Pick<App, 'handle'>, findCaller: FindCaller): RequestHandler {
  return async (request, response) => {
    await send(await app.handle(toRequest(request), await findCaller(request)), response);
  };
}
