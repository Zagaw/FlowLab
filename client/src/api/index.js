let csrfToken = null;
let csrfRequest = null;
export class ApiError extends Error {
  constructor(error, status) {
    super(error.message);
    Object.assign(this, error);
    this.status = status;
  }
}
export async function api(path, { method = 'GET', body, key, signal } = {}) {
  if (method !== 'GET' && !csrfToken) await ensureCsrf();
  const response = await fetch(`/api/v1${path}`, {
    method,
    signal,
    credentials: 'same-origin',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(method === 'GET' ? {} : { 'X-CSRF-Token': csrfToken }),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    if (response.status === 403) csrfToken = null;
    throw new ApiError(payload.error, response.status);
  }
  if (payload.data?.csrfToken) csrfToken = payload.data.csrfToken;
  return payload.data;
}
export async function ensureCsrf() {
  if (!csrfRequest)
    csrfRequest = api('/auth/csrf').finally(() => {
      csrfRequest = null;
    });
  return csrfRequest;
}
export function clearCsrf() {
  csrfToken = null;
}
export async function allPages(path) {
  const items = [];
  let cursor;
  do {
    const p = await api(
      `${path}${path.includes('?') ? '&' : '?'}limit=100${cursor ? `&cursor=${cursor}` : ''}`,
    );
    items.push(...p.items);
    cursor = p.nextCursor;
  } while (cursor);
  return items;
}
export function download(name, value) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
