import { parseDefinition, operators } from '../schemas/index.js';
import { canonical } from '../serialization/index.js';
import { indexGraph, reachable } from '../graph/index.js';

export const VALIDATOR_VERSION = '1.0.0';
/** Validate business correctness while retaining contract-safe, incomplete drafts. */
export function validateWorkflow(value) {
  const d = parseDefinition(value);
  const g = indexGraph(d);
  const issues = [];
  const add = (
    code,
    message,
    nodeId = null,
    edgeId = null,
    diagnosticRunnable = false,
    severity = 'error',
    suggestion = 'Review the selected element and its connections.',
    path = '',
  ) =>
    issues.push({ code, severity, message, nodeId, edgeId, path, diagnosticRunnable, suggestion });
  const starts = d.nodes.filter((n) => n.type === 'start');
  const ends = d.nodes.filter((n) => n.type === 'end');
  if (starts.length !== 1) add('START_COUNT', 'The workflow needs exactly one start.');
  if (!ends.length) add('NO_END', 'Add at least one end node.');
  for (const n of d.nodes) {
    const out = g.outgoing.get(n.id),
      inc = g.incoming.get(n.id);
    if (n.type === 'start') {
      if (inc.length) add('START_INCOMING', 'A start cannot have incoming connections.', n.id);
      if (out.length > 1)
        add('START_BRANCHING', 'A start permits exactly one outgoing connection.', n.id);
    }
    if (n.type === 'end' && out.length)
      add('END_OUTGOING', 'An end cannot have outgoing connections.', n.id);
    if (n.type === 'task') {
      if (!d.roles.some((r) => r.id === n.config.roleId))
        add('INVALID_ROLE', `${n.label} needs a declared business role.`, n.id);
      if (!n.config.outcomes.length) add('NO_TASK_OUTCOMES', `${n.label} needs an outcome.`, n.id);
      for (const outcome of n.config.outcomes) {
        const matching = out.filter(
          (e) => e.routing.type === 'outcome' && e.routing.outcome === outcome,
        );
        if (!matching.length)
          add(
            'MISSING_OUTCOME_ROUTE',
            `${n.label} has no route for outcome '${outcome}'.`,
            n.id,
            null,
            true,
            'error',
            `Connect the ${outcome} outcome to an end or revision task.`,
            `nodes.${n.id}.config.outcomes`,
          );
        if (matching.length > 1)
          add('DUPLICATE_OUTCOME_ROUTE', `${n.label} has multiple routes for '${outcome}'.`, n.id);
      }
    }
    if (n.type !== 'end' && n.type !== 'task' && !out.length)
      add('DEAD_END', `${n.label} has no outgoing route.`, n.id, null, true);
    if (n.type === 'decision') {
      const fallbacks = out.filter((e) => e.routing.type === 'fallback');
      if (fallbacks.length > 1)
        add('MULTIPLE_FALLBACKS', 'A decision permits only one fallback.', n.id);
      if (!fallbacks.length)
        add(
          'NO_FALLBACK',
          `${n.label} has no fallback. Some scenarios may stop.`,
          n.id,
          null,
          true,
          'warning',
        );
      const seen = new Set();
      for (const e of [...out].sort((a, b) => a.id.localeCompare(b.id)))
        if (e.routing.type === 'condition') {
          const key = canonical(e.routing.condition);
          if (seen.has(key))
            add(
              'DUPLICATE_CONDITION',
              'Identical conditions can match together.',
              n.id,
              e.id,
              true,
            );
          seen.add(key);
        }
    }
    for (const e of out) {
      if (
        !{ start: ['always'], task: ['outcome'], decision: ['condition', 'fallback'], end: [] }[
          n.type
        ].includes(e.routing.type)
      )
        add('INVALID_ROUTING', `Route '${e.routing.type}' is invalid for ${n.type}.`, n.id, e.id);
      if (
        n.type === 'task' &&
        e.routing.type === 'outcome' &&
        !n.config.outcomes.includes(e.routing.outcome)
      )
        add('UNKNOWN_OUTCOME_ROUTE', 'Route refers to an undeclared task outcome.', n.id, e.id);
      if (e.routing.type === 'condition') {
        const check = (c) => {
          if (c.kind === 'group') {
            c.conditions.forEach(check);
            return;
          }
          const f = d.inputFields.find((f) => f.key === c.field);
          if (
            !f ||
            !operators[f.type].includes(c.operator) ||
            (f.type === 'enum' && Object.hasOwn(c, 'value') && !f.options.includes(c.value))
          )
            add(
              'INVALID_CONDITION',
              `Condition for '${c.field}' is incompatible with the input schema.`,
              n.id,
              e.id,
            );
        };
        check(e.routing.condition);
      }
    }
  }
  const forward = reachable(
    starts.map((n) => n.id),
    g.outgoing,
  );
  const backward = reachable(
    ends.map((n) => n.id),
    g.incoming,
    true,
  );
  for (const n of d.nodes) {
    if (!forward.has(n.id))
      add(
        'UNREACHABLE_NODE',
        `${n.label} cannot be reached from the start.`,
        n.id,
        null,
        true,
        'warning',
      );
    else if (!backward.has(n.id))
      add('NO_PATH_TO_END', `${n.label} has no graph path to an end.`, n.id, null, true);
  }
  const color = new Map();
  const dfs = (id) => {
    color.set(id, 1);
    for (const e of g.outgoing.get(id)) {
      if (color.get(e.target) === 1)
        add(
          'CYCLE',
          'A cycle can repeat visits. Execution bounds still apply.',
          id,
          e.id,
          true,
          'warning',
        );
      else if (!color.has(e.target)) dfs(e.target);
    }
    color.set(id, 2);
  };
  for (const n of d.nodes) if (!color.has(n.id)) dfs(n.id);
  issues.sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1) ||
      a.code.localeCompare(b.code) ||
      (a.nodeId ?? '').localeCompare(b.nodeId ?? '') ||
      (a.edgeId ?? '').localeCompare(b.edgeId ?? ''),
  );
  const errors = issues.filter((i) => i.severity === 'error');
  return {
    issues,
    errorCount: errors.length,
    warningCount: issues.length - errors.length,
    canRunStrict: !errors.length,
    canRunDiagnostic: errors.every((i) => i.diagnosticRunnable),
  };
}
