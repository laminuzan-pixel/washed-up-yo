// Neon Object Storage (S3-compatible) for expense receipts. Signs requests with AWS SigV4 by hand instead of
// pulling in the AWS SDK for two calls: put an object, and a short-lived link to read one.
import 'server-only';
import { createHash, createHmac } from 'node:crypto';

type Creds = { endpoint: string; bucket: string; region: string; accessKey: string; secretKey: string };

function creds(): Creds {
  const c = {
    endpoint: process.env.AWS_ENDPOINT_URL_S3 ?? '',
    bucket: process.env.S3_BUCKET ?? '',
    region: process.env.AWS_REGION ?? '',
    accessKey: process.env.AWS_ACCESS_KEY_ID ?? '',
    secretKey: process.env.AWS_SECRET_ACCESS_KEY ?? '',
  };
  if (Object.values(c).some((v) => !v)) throw new Error('Receipt storage is not set up (AWS_ENDPOINT_URL_S3, S3_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY).');
  return c;
}

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * SigV4 for one request. Returns the signature and the pieces the caller puts in headers or the query string.
 * Exported for the test against AWS's published example.
 */
export function sign(c: Creds, method: string, path: string, query: Record<string, string>, headers: Record<string, string>, payloadHash: string, at: Date) {
  const amzDate = at.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const scope = `${amzDate.slice(0, 8)}/${c.region}/s3/aws4_request`;
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join('&');
  const names = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.trim()]));
  const signedHeaders = names.join(';');
  const canonical = [method, path, qs, names.map((h) => `${h}:${lower[h]}\n`).join(''), signedHeaders, payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${c.secretKey}`, amzDate.slice(0, 8)), c.region), 's3'), 'aws4_request');
  return { signature: createHmac('sha256', key).update(toSign).digest('hex'), amzDate, scope, signedHeaders, qs };
}

const objectPath = (c: Creds, key: string) => `/${c.bucket}/${key.split('/').map(enc).join('/')}`;

/** Stores the file under `key`. Throws when storage refuses it. */
export async function putObject(key: string, body: Uint8Array, contentType: string) {
  const c = creds();
  const url = new URL(c.endpoint);
  const path = objectPath(c, key);
  const hash = sha256(body);
  const at = new Date();
  const headers = { host: url.host, 'content-type': contentType, 'x-amz-content-sha256': hash, 'x-amz-date': at.toISOString().replace(/[-:]|\.\d{3}/g, '') };
  const sig = sign(c, 'PUT', path, {}, headers, hash, at);
  const res = await fetch(`${url.origin}${path}`, {
    method: 'PUT',
    body: body as BodyInit,
    headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${c.accessKey}/${sig.scope}, SignedHeaders=${sig.signedHeaders}, Signature=${sig.signature}` },
  });
  if (!res.ok) throw new Error(`Receipt upload failed: ${res.status} ${await res.text()}`);
}

/** A link that opens the object for `seconds`, then stops working. */
export function presignGet(key: string, seconds = 300, at = new Date()) {
  const c = creds();
  const url = new URL(c.endpoint);
  const path = objectPath(c, key);
  const amzDate = at.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const query = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${c.accessKey}/${amzDate.slice(0, 8)}/${c.region}/s3/aws4_request`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(seconds),
    'X-Amz-SignedHeaders': 'host',
  };
  const sig = sign(c, 'GET', path, query, { host: url.host }, 'UNSIGNED-PAYLOAD', at);
  return `${url.origin}${path}?${sig.qs}&X-Amz-Signature=${sig.signature}`;
}
