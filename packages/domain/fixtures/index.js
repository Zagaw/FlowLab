import purchase from './purchase.json' with { type: 'json' };
export { purchase };
export const purchaseScenarios = [
  ['Small purchase', 200000, null, 'approved'],
  ['Above limit approved', 1200000, 'approved', 'approved'],
  ['Above limit rejected', 1200000, 'rejected', 'rejected'],
  ['Boundary amount', 500000, null, 'approved'],
].map(([name, amount, outcome, businessOutcome]) => ({
  name,
  description: 'Equipment purchase acceptance scenario',
  inputs: { amount, department: 'development', requestTitle: 'Laptop purchase' },
  taskOutcomes: outcome ? { manager: [outcome] } : {},
  expectation: { status: 'completed', businessOutcome, errorCode: null },
}));
export const missingRejection = structuredClone(purchase);
missingRejection.name = 'Equipment purchase — missing rejection route';
missingRejection.edges = missingRejection.edges.filter((e) => e.id !== 'e-manager-rejected');
export const diagnosticScenario = {
  ...structuredClone(purchaseScenarios[2]),
  name: 'Missing rejection route',
  expectation: { status: 'stopped', businessOutcome: null, errorCode: 'MISSING_OUTCOME_ROUTE' },
};
export function blankDefinition(name = 'Untitled process') {
  return {
    formatVersion: 1,
    name,
    description: '',
    roles: [],
    inputFields: [],
    nodes: [],
    edges: [],
  };
}
export const repair = {
  formatVersion: 1,
  name: 'Repair shop',
  description: 'Quote acceptance, repair and explicit inspection exceptions.',
  roles: [{ id: 'technician', name: 'Technician' }],
  inputFields: [
    { key: 'quoteAccepted', label: 'Customer accepts quote', type: 'boolean', required: true },
  ],
  nodes: [
    { id: 'received', type: 'start', label: 'Received', position: { x: 260, y: 0 }, config: {} },
    {
      id: 'diagnosis',
      type: 'task',
      label: 'Diagnosis',
      position: { x: 260, y: 130 },
      config: { roleId: 'technician', outcomes: ['diagnosed'], durationMinutes: 15 },
    },
    {
      id: 'quote',
      type: 'decision',
      label: 'Customer accepts quote?',
      position: { x: 260, y: 260 },
      config: {},
    },
    {
      id: 'repair',
      type: 'task',
      label: 'Repair',
      position: { x: 260, y: 390 },
      config: { roleId: 'technician', outcomes: ['repaired', 'unrepairable'], durationMinutes: 60 },
    },
    {
      id: 'inspection',
      type: 'task',
      label: 'Final inspection',
      position: { x: 260, y: 520 },
      config: { roleId: 'technician', outcomes: ['passed', 'failed'], durationMinutes: 10 },
    },
    {
      id: 'ready',
      type: 'end',
      label: 'Ready for pickup',
      position: { x: 260, y: 650 },
      config: { outcome: 'ready' },
    },
    {
      id: 'rejected',
      type: 'end',
      label: 'Returned without repair',
      position: { x: 600, y: 390 },
      config: { outcome: 'rejected' },
    },
  ],
  edges: [
    { id: 'r1', source: 'received', target: 'diagnosis', label: '', routing: { type: 'always' } },
    {
      id: 'r2',
      source: 'diagnosis',
      target: 'quote',
      label: 'Diagnosed',
      routing: { type: 'outcome', outcome: 'diagnosed' },
    },
    {
      id: 'r3',
      source: 'quote',
      target: 'repair',
      label: 'Accepted',
      routing: {
        type: 'condition',
        condition: { kind: 'predicate', field: 'quoteAccepted', operator: 'eq', value: true },
      },
    },
    {
      id: 'r4',
      source: 'quote',
      target: 'rejected',
      label: 'Otherwise',
      routing: { type: 'fallback' },
    },
    {
      id: 'r5',
      source: 'repair',
      target: 'inspection',
      label: 'Repaired',
      routing: { type: 'outcome', outcome: 'repaired' },
    },
    {
      id: 'r6',
      source: 'repair',
      target: 'rejected',
      label: 'Unrepairable',
      routing: { type: 'outcome', outcome: 'unrepairable' },
    },
    {
      id: 'r7',
      source: 'inspection',
      target: 'ready',
      label: 'Passed',
      routing: { type: 'outcome', outcome: 'passed' },
    },
    {
      id: 'r8',
      source: 'inspection',
      target: 'rejected',
      label: 'Failed inspection',
      routing: { type: 'outcome', outcome: 'failed' },
    },
  ],
};
export const repairScenarios = [
  {
    name: 'Successful repair',
    description: '',
    inputs: { quoteAccepted: true },
    taskOutcomes: { repair: ['repaired'], inspection: ['passed'] },
    expectation: { status: 'completed', businessOutcome: 'ready' },
  },
  {
    name: 'Quote declined',
    description: '',
    inputs: { quoteAccepted: false },
    taskOutcomes: {},
    expectation: { status: 'completed', businessOutcome: 'rejected' },
  },
  {
    name: 'Unrepairable equipment',
    description: '',
    inputs: { quoteAccepted: true },
    taskOutcomes: { repair: ['unrepairable'] },
    expectation: { status: 'completed', businessOutcome: 'rejected' },
  },
  {
    name: 'Inspection failed',
    description: '',
    inputs: { quoteAccepted: true },
    taskOutcomes: { repair: ['repaired'], inspection: ['failed'] },
    expectation: { status: 'completed', businessOutcome: 'rejected' },
  },
];
export const templates = {
  purchase: { definition: purchase, scenarios: purchaseScenarios },
  repair: { definition: repair, scenarios: repairScenarios },
};
