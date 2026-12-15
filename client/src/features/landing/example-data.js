import {
  purchase,
  purchaseScenarios,
  missingRejection,
  diagnosticScenario,
} from '@flowlab/domain/fixtures';

// Reviewed template illustrations, not authoritative executions of a user's workflow.
const examples = [
  {
    key: 'small',
    label: 'Small purchase',
    scenario: purchaseScenarios[0],
    definition: purchase,
    nodeIds: ['start', 'amount-check', 'finance', 'approved'],
    edgeIds: ['e-start-check', 'e-check-finance', 'e-finance-approved'],
    explanation: 'At or below 500,000 MMK, the request goes straight to Finance.',
  },
  {
    key: 'approved',
    label: 'Approved',
    scenario: purchaseScenarios[1],
    definition: purchase,
    nodeIds: ['start', 'amount-check', 'manager', 'finance', 'approved'],
    edgeIds: ['e-start-check', 'e-check-manager', 'e-manager-finance', 'e-finance-approved'],
    explanation: 'The amount needs manager review. An approved outcome continues to Finance.',
  },
  {
    key: 'rejected',
    label: 'Rejected',
    scenario: purchaseScenarios[2],
    definition: purchase,
    nodeIds: ['start', 'amount-check', 'manager', 'rejected'],
    edgeIds: ['e-start-check', 'e-check-manager', 'e-manager-rejected'],
    explanation:
      'The manager rejects the request. It completes with the business outcome “rejected”.',
  },
  {
    key: 'missing',
    label: 'Missing route',
    scenario: diagnosticScenario,
    definition: missingRejection,
    nodeIds: ['start', 'amount-check', 'manager'],
    edgeIds: ['e-start-check', 'e-check-manager'],
    explanation: 'Diagnostic mode stops at Manager review: the rejected outcome has no route.',
  },
];

export const purchaseExamples = examples.map((example) => ({
  ...example,
  processingMinutes: example.nodeIds.reduce(
    (sum, id) =>
      sum + (example.definition.nodes.find((n) => n.id === id)?.config.durationMinutes ?? 0),
    0,
  ),
}));
