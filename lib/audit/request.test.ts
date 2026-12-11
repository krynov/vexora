import { describe, expect, it } from "vitest";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "./request";

const URL = "http://localhost/api/audit";

function jsonRequest(body: string, headers: Record<string, string> = {}) {
  return new Request(URL, {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("readJsonBody", () => {
  it("parses a valid JSON body", async () => {
    await expect(readJsonBody(jsonRequest('{"url":"https://example.com"}'))).resolves.toEqual({
      url: "https://example.com",
    });
  });

  it("rejects an unsupported content type", async () => {
    const request = jsonRequest("url=https://example.com", {
      "content-type": "application/x-www-form-urlencoded",
    });
    await expect(readJsonBody(request)).rejects.toBeInstanceOf(UnsupportedMediaTypeError);
  });

  it("rejects a declared body larger than the limit", async () => {
    const request = jsonRequest(JSON.stringify({ url: "a".repeat(5000) }));
    await expect(readJsonBody(request, 1024)).rejects.toBeInstanceOf(PayloadTooLargeError);
  });

  it("rejects a streamed body larger than the limit without content-length", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("x".repeat(3000)));
        controller.close();
      },
    });
    const request = new Request(URL, {
      method: "POST",
      body: stream,
      duplex: "half",
      headers: { "content-type": "application/json" },
    } as RequestInit & { duplex: "half" });

    await expect(readJsonBody(request, 1024)).rejects.toBeInstanceOf(PayloadTooLargeError);
  });

  it("rejects malformed JSON", async () => {
    await expect(readJsonBody(jsonRequest("{not json"))).rejects.toBeInstanceOf(SyntaxError);
  });

  it("rejects an empty body", async () => {
    const request = new Request(URL, { method: "POST" });
    await expect(readJsonBody(request)).rejects.toBeInstanceOf(SyntaxError);
  });
});
