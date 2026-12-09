export const SELFTEST_HEADER_NAME = 'x-llmworth-selftest';
export const SELFTEST_HEADER_VALUE = '1';
export const SELFTEST_HEADERS = Object.freeze({ 'x-llmworth-selftest': '1' });
export const SELFTEST_CLIENT_INFO = Object.freeze({ name: 'llmworth-smoke', version: '1.0.0' });
export const PROBE_CLIENT_INFO = Object.freeze({ name: 'llmworth-probe', version: '1.0.0' });

export function selftestFetch(url, init = {}) {
  const headers = new Headers(init.headers ?? {});
  for (const [name, value] of Object.entries(SELFTEST_HEADERS)) headers.set(name, value);
  return fetch(url, { ...init, headers });
}
