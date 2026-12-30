import type { NextApiRequest } from "next";
import { Readable } from "node:stream";

export async function multipartRequest(form: FormData, length?: number) {
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer()).subarray(0, length);
  return rawRequest(body, encoded.headers.get("content-type")!);
}

export function rawRequest(body: Buffer, contentType: string) {
  return Object.assign(Readable.from([body]), {
    method: "POST",
    headers: {
      "content-type": contentType,
      "content-length": String(body.length),
    },
    cookies: {},
  }) as unknown as NextApiRequest;
}
