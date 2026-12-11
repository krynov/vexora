/** Request parsing helpers with hard limits, used by public API routes. */

export class PayloadTooLargeError extends Error {
  constructor() {
    super("Request body is too large.");
    this.name = "PayloadTooLargeError";
  }
}

export class UnsupportedMediaTypeError extends Error {
  constructor() {
    super("Send a JSON request body.");
    this.name = "UnsupportedMediaTypeError";
  }
}

const JSON_CONTENT_TYPE = /^application\/(?:[\w!#$&^_.+-]+\+)?json\b/i;

/**
 * Read a JSON request body without ever buffering more than `maxBytes`.
 *
 * `content-length` is checked first for a cheap rejection, but the stream is
 * also counted because chunked requests can omit or lie about the length.
 */
export async function readJsonBody(request: Request, maxBytes = 4_096): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > maxBytes) {
    throw new PayloadTooLargeError();
  }

  const contentType = request.headers.get("content-type");
  if (contentType && !JSON_CONTENT_TYPE.test(contentType)) {
    throw new UnsupportedMediaTypeError();
  }

  if (!request.body) {
    throw new SyntaxError("Empty request body.");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(body));
}
