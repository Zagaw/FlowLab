/** Evaluate every bounded AST item and return compact, deterministic explanations. */
export function evaluateCondition(condition, inputs, checkpoint = () => {}) {
  checkpoint();
  if (condition.kind === 'group') {
    const children = condition.conditions.map((c) => evaluateCondition(c, inputs, checkpoint));
    return {
      kind: 'group',
      operator: condition.operator,
      result:
        condition.operator === 'all'
          ? children.every((c) => c.result)
          : children.some((c) => c.result),
      children,
    };
  }
  const { field, operator, value } = condition;
  const actual = inputs[field];
  const exists = Object.hasOwn(inputs, field) && actual !== null;
  let result = false;
  if (operator === 'exists') result = exists;
  else if (operator === 'notExists') result = !exists;
  else if (exists) {
    switch (operator) {
      case 'eq':
        result = actual === value;
        break;
      case 'neq':
        result = actual !== value;
        break;
      case 'gt':
        result = actual > value;
        break;
      case 'gte':
        result = actual >= value;
        break;
      case 'lt':
        result = actual < value;
        break;
      case 'lte':
        result = actual <= value;
        break;
      case 'contains':
        result = actual.includes(value);
        break;
      case 'startsWith':
        result = actual.startsWith(value);
        break;
    }
  }
  return {
    kind: 'predicate',
    field,
    operator,
    ...(Object.hasOwn(condition, 'value') ? { expected: value } : {}),
    exists,
    result,
  };
}
export function selectDecision(edges, inputs, checkpoint) {
  const evaluatedRules = edges
    .filter((e) => e.routing.type === 'condition')
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => ({ edgeId: e.id, ...evaluateCondition(e.routing.condition, inputs, checkpoint) }));
  const matching = evaluatedRules.filter((e) => e.result);
  const edge =
    matching.length === 1
      ? edges.find((e) => e.id === matching[0].edgeId)
      : matching.length === 0
        ? edges.find((e) => e.routing.type === 'fallback')
        : null;
  return {
    edge,
    evaluatedRules,
    errorCode: matching.length > 1 ? 'AMBIGUOUS_BRANCH' : edge ? null : 'NO_MATCHING_BRANCH',
  };
}
