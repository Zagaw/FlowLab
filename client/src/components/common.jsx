import { useState, useId, cloneElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, allPages } from '../api/index.js';
export function useApi(path, { list = false, ...options } = {}) {
  return useQuery({
    queryKey: [path],
    queryFn: () => (list ? allPages(path) : api(path)),
    retry: false,
    ...options,
  });
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [notice, setNotice] = useState('');
  const act = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, notice, setNotice, setError, act };
}
export function Message({ error, notice }) {
  return (
    <>
      {error && (
        <div role="alert">
          <div className="error">
            <strong>{error.code || 'Request failed'}</strong> — {error.message}
            {error.details && (
              <details>
                <summary>Details</summary>
                <pre>{JSON.stringify(error.details, null, 2)}</pre>
              </details>
            )}
          </div>
        </div>
      )}
      {notice && (
        <p className="notice" role="status" aria-live="polite">
          {notice}
        </p>
      )}
    </>
  );
}
export function Loading({ query, children }) {
  if (query.isPending) return <p role="status">Loading…</p>;
  if (query.error) return <Message error={query.error} />;
  return children(query.data);
}
export function Field({ label, children, ...props }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children ? cloneElement(children, { id }) : <input id={id} {...props} />}
    </div>
  );
}
export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}
