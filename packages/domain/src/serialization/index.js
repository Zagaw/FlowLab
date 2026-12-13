import { DomainError, parseDefinition, screen } from '../schemas/index.js';
/** Canonical JSON: sort object keys recursively and preserve array order. */
export function canonical(value) {
  screen(value);
  const encode = (v) =>
    Array.isArray(v)
      ? `[${v.map(encode).join(',')}]`
      : v && typeof v === 'object'
        ? `{${Object.keys(v)
            .sort()
            .filter((k) => v[k] !== undefined)
            .map((k) => `${JSON.stringify(k)}:${encode(v[k])}`)
            .join(',')}}`
        : JSON.stringify(v);
  return encode(value);
}
/** SHA-256, using the standard Web Crypto API shared by Node 24 and browsers. */
export async function hash(value) {
  return Array.from(
    new Uint8Array(
      await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value))),
    ),
  )
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
}
export function exportWorkflow(definition, exportedAt = new Date().toISOString()) {
  return {
    kind: 'flowlab.workflow',
    formatVersion: 1,
    exportedAt,
    definition: parseDefinition(definition),
  };
}
export function importWorkflow(envelope) {
  screen(envelope);
  if (
    !envelope ||
    envelope.kind !== 'flowlab.workflow' ||
    envelope.formatVersion !== 1 ||
    Object.keys(envelope).some(
      (k) => !['kind', 'formatVersion', 'exportedAt', 'definition'].includes(k),
    )
  )
    throw new DomainError(
      'UNSUPPORTED_FORMAT',
      'Choose a formatVersion 1 flowlab.workflow JSON export.',
    );
  return parseDefinition(envelope.definition);
}
