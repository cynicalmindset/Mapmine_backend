import http from "node:http";
import { PassThrough } from "node:stream";
import type express from "express";
import app from "../../src/app.js";

export interface TestHttpResponse<T = unknown> {
  status: number;
  headers: http.OutgoingHttpHeaders;
  body: T;
  rawBody: string;
}

function dispatchToExpress<T = unknown>(
  targetApp: express.Express,
  method: string,
  url: string,
  headers: Record<string, string>,
  payload?: Buffer | string
): Promise<TestHttpResponse<T>> {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket as never);
    req.method = method;
    req.url = url;
    req.headers = headers;

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];

    res.write = ((chunk: string | Uint8Array) => {
      chunks.push(Buffer.from(chunk));
      return true;
    }) as typeof res.write;

    res.end = ((chunk?: string | Uint8Array) => {
      if (chunk) {
        chunks.push(Buffer.from(chunk));
      }
      const rawBody = Buffer.concat(chunks).toString("utf8");
      try {
        const parsed = rawBody ? (JSON.parse(rawBody) as T) : (null as T);
        resolve({
          status: res.statusCode,
          headers: res.getHeaders(),
          body: parsed,
          rawBody,
        });
      } catch (err) {
        reject(err);
      }
      return res;
    }) as typeof res.end;

    targetApp(req, res);
    if (payload !== undefined) {
      req.push(payload);
    }
    req.complete = true;
    req.push(null);
  });
}

export function requestApp<T = unknown>(
  method: string,
  url: string,
  options?: {
    json?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
  }
): Promise<TestHttpResponse<T>> {
  const payload =
    options?.rawBody !== undefined
      ? options.rawBody
      : options?.json !== undefined
        ? JSON.stringify(options.json)
        : undefined;

  const headers: Record<string, string> = { ...(options?.headers ?? {}) };
  if (payload !== undefined) {
    headers["content-type"] ??= "application/json";
    headers["content-length"] = String(Buffer.byteLength(payload));
  }

  return dispatchToExpress<T>(app, method, url, headers, payload);
}

export function requestMultipart<T = unknown>(
  method: string,
  url: string,
  options?: {
    targetApp?: express.Express;
    headers?: Record<string, string>;
    file?: {
      fieldName: string;
      filename: string;
      mimeType: string;
      content: Buffer;
    };
  }
): Promise<TestHttpResponse<T>> {
  const boundary = "----MapMineTestBoundary12345";
  const headers: Record<string, string> = { ...(options?.headers ?? {}) };

  let payload: Buffer;
  if (options?.file) {
    const { fieldName, filename, mimeType, content } = options.file;
    const preamble = Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
        `Content-Type: ${mimeType}\r\n\r\n`
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`);
    payload = Buffer.concat([preamble, content, epilogue]);
  } else {
    payload = Buffer.from(`--${boundary}--\r\n`);
  }

  headers["content-type"] = `multipart/form-data; boundary=${boundary}`;
  headers["content-length"] = String(payload.length);

  return dispatchToExpress<T>(
    options?.targetApp ?? app,
    method,
    url,
    headers,
    payload
  );
}
