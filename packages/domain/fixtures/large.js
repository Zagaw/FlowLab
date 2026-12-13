/** A 100-node/300-edge strict-valid fixture for measured bounded workloads. */
export function largeDefinition() {
  const nodes = Array.from({ length: 100 }, (_, i) => ({
    id: `n${i}`,
    label: `Node ${i}`,
    type: i === 0 ? 'start' : i === 1 ? 'decision' : i === 99 ? 'end' : 'task',
    position: { x: (i % 10) * 240, y: Math.floor(i / 10) * 150 },
    config:
      i === 99
        ? { outcome: 'done' }
        : i > 1
          ? { roleId: 'worker', outcomes: ['completed'], durationMinutes: 1 }
          : {},
  }));
  const edges = Array.from({ length: 99 }, (_, i) => ({
    id: `chain${i}`,
    source: `n${i}`,
    target: `n${i + 1}`,
    label: '',
    routing:
      i === 0
        ? { type: 'always' }
        : i === 1
          ? { type: 'fallback' }
          : { type: 'outcome', outcome: 'completed' },
  }));
  for (let i = 0; i < 201; i++)
    edges.push({
      id: `condition${String(i).padStart(3, '0')}`,
      source: 'n1',
      target: `n${2 + (i % 98)}`,
      label: `x = ${i + 1}`,
      routing: {
        type: 'condition',
        condition: { kind: 'predicate', field: 'x', operator: 'eq', value: i + 1 },
      },
    });
  return {
    formatVersion: 1,
    name: 'Bounded large fixture',
    description: '100 nodes, 300 edges, 201 evaluated predicates',
    roles: [{ id: 'worker', name: 'Worker' }],
    inputFields: [{ key: 'x', label: 'X', type: 'number', required: true }],
    nodes,
    edges,
  };
}
