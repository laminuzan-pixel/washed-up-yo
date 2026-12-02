import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const { sign } = await import('@/server/storage');

describe('receipt storage signing', () => {
  it('matches AWS’s published SigV4 presigned-URL example', () => {
    const c = { endpoint: '', bucket: '', region: 'us-east-1', accessKey: 'AKIAIOSFODNN7EXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
    const query = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': 'AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request',
      'X-Amz-Date': '20130524T000000Z',
      'X-Amz-Expires': '86400',
      'X-Amz-SignedHeaders': 'host',
    };
    const sig = sign(c, 'GET', '/test.txt', query, { host: 'examplebucket.s3.amazonaws.com' }, 'UNSIGNED-PAYLOAD', new Date('2013-05-24T00:00:00Z'));
    expect(sig.signature).toBe('aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
  });
});
