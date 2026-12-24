/** The largest body that is taken. No CRM documents a report of changes near this size, and answers are far smaller. */
const mostBytes = 1_048_576;

/** The request with its whole body in memory, or undefined when the body is too large. The rest is then not read. */
export async function inMemory(request: Request): Promise<Request | undefined> {
  if (request.body === null) return request;
  const body: AsyncIterable<Uint8Array> = request.body;
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of body) {
    length += chunk.byteLength;
    if (length > mostBytes) return undefined;
    chunks.push(chunk);
  }
  const { url, method, headers } = request;
  return new Request(url, { method, headers, body: Buffer.concat(chunks) });
}
