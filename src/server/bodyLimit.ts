import { ApiError } from './http';

const REQUEST_BODY_LIMIT_BYTES = 64 * 1024;

export const readRequestTextWithLimit = async (
  request: Request,
): Promise<string> => {
  const contentLength = request.headers.get('content-length');
  if (
    contentLength &&
    /^[0-9]+$/u.test(contentLength) &&
    Number(contentLength) > REQUEST_BODY_LIMIT_BYTES
  ) {
    throw new ApiError(413, 'Request body is too large', 'payload_too_large');
  }
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > REQUEST_BODY_LIMIT_BYTES) {
        throw new ApiError(
          413,
          'Request body is too large',
          'payload_too_large',
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!totalBytes) return '';
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
};
