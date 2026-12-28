/** The largest body that is taken. No CRM documents a report of changes near this size, and answers are far smaller. */
const mostBytes = 1_048_576;

/**
 * How much of a larger body is read, and thrown away. A sender that is still sending when the reading stops sees a
 * broken connection in place of the answer.
 */
const mostRead = 16 * mostBytes;

/** The request with its whole body in memory, or undefined when the body is too large. */
export async function inMemory(request: Request): Promise<Request | undefined> {
  if (request.body === null) return request;
  const body: AsyncIterable<Uint8Array> = request.body;
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of body) {
    length += chunk.byteLength;
    if (length <= mostBytes) chunks.push(chunk);
    else chunks.length = 0;
    if (length > mostRead) break;
  }
  if (length > mostBytes) return undefined;
  const { url, method, headers } = request;
  return new Request(url, { method, headers, body: Buffer.concat(chunks) });
}
