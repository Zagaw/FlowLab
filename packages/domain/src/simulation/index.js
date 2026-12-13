import {
  DomainError,
  ENGINE_VERSION,
  LIMITS,
  parseDefinition,
  parseScenario,
  parseOptions,
  validateScenario,
} from '../schemas/index.js';
import { validateWorkflow } from '../validation/index.js';
import { indexGraph } from '../graph/index.js';
import { selectDecision } from '../rules/index.js';

/**
 * Synchronous, side-effect-free deterministic engine. Budget dependencies support controlled tests.
 * @param {{definition:object,scenario:object,options?:object,engineVersion?:string}} request
 * @param {{now?:Function,computeMs?:number,traceBytes?:number}} budgets
 */
export function simulate(
  { definition, scenario, options = {}, engineVersion = ENGINE_VERSION },
  budgets = {},
) {
  const now = budgets.now ?? (() => performance.now());
  const deadline = now() + (budgets.computeMs ?? LIMITS.computeMs);
  const checkpoint = () => {
    if (now() > deadline)
      throw new DomainError('COMPUTATION_LIMIT_EXCEEDED', 'Computation budget reached.');
  };
  const d = parseDefinition(definition),
    s = parseScenario(scenario),
    o = parseOptions(options);
  const validationReport = validateWorkflow(d);
  if (!(o.mode === 'strict' ? validationReport.canRunStrict : validationReport.canRunDiagnostic))
    throw new DomainError(
      'WORKFLOW_BLOCKED',
      'Workflow validation blocks this execution mode.',
      validationReport,
      422,
    );
  validateScenario(d, s, o);
  const g = indexGraph(d),
    visits = new Map(),
    cursors = new Map(),
    events = [];
  let elapsed = 0,
    bytes = new TextEncoder().encode(JSON.stringify(validationReport)).length + 65536,
    current = d.nodes.find((n) => n.type === 'start').id;
  const result = {
    status: 'stopped',
    businessOutcome: null,
    termination: null,
    events,
    metrics: null,
    warnings: [],
    engineVersion,
    validationReport,
    expectationResult: 'not_asserted',
  };
  const stop = (code) => {
    result.termination = { code, message: code.replaceAll('_', ' ').toLowerCase() };
  };
  while (current) {
    if (events.length >= o.maxSteps) {
      stop('STEP_LIMIT_EXCEEDED');
      break;
    }
    try {
      checkpoint();
      const n = g.nodes.get(current),
        out = g.outgoing.get(current);
      let edge,
        errorCode,
        outcome = null,
        nextElapsed = elapsed,
        cursor = cursors.get(current) ?? 0,
        consume = false;
      const e = {
        stepIndex: events.length + 1,
        nodeId: n.id,
        nodeType: n.type,
        nodeLabel: n.label,
        visitIndex: (visits.get(n.id) ?? 0) + 1,
        selectedOutcome: null,
        evaluatedRules: [],
        selectedEdgeId: null,
        nextNodeId: null,
        elapsedMinutesBefore: elapsed,
        elapsedMinutesAfter: elapsed,
        eventStatus: 'transitioned',
        message: '',
        error: null,
      };
      if (n.type === 'end') {
        e.eventStatus = 'completed';
        e.message = `Completed with business outcome '${n.config.outcome}'.`;
      } else if (n.type === 'decision') {
        const choice = selectDecision(out, s.inputs, checkpoint);
        edge = choice.edge;
        errorCode = choice.errorCode;
        e.evaluatedRules = choice.evaluatedRules;
      } else if (n.type === 'task') {
        nextElapsed += n.config.durationMinutes;
        if (Object.hasOwn(s.taskOutcomes, n.id)) {
          const seq = s.taskOutcomes[n.id];
          if (cursor >= seq.length) errorCode = 'OUTCOME_SEQUENCE_EXHAUSTED';
          else {
            outcome = seq[cursor];
            consume = true;
          }
        } else if (n.config.outcomes.length === 1) outcome = n.config.outcomes[0];
        else errorCode = 'MISSING_TASK_OUTCOME';
        if (!errorCode) {
          edge = out.find((e) => e.routing.type === 'outcome' && e.routing.outcome === outcome);
          if (!edge) errorCode = 'MISSING_OUTCOME_ROUTE';
        }
        e.selectedOutcome = outcome;
      } else edge = out[0];
      if (n.type !== 'end' && !edge && !errorCode) errorCode = 'DEAD_END';
      e.elapsedMinutesAfter = nextElapsed;
      if (errorCode) {
        e.eventStatus = 'stopped';
        e.error = {
          code: errorCode,
          message: `${n.label}: ${errorCode.replaceAll('_', ' ').toLowerCase()}.`,
        };
        e.message = e.error.message;
      } else if (edge) {
        e.selectedEdgeId = edge.id;
        e.nextNodeId = edge.target;
        e.message = outcome
          ? `Outcome '${outcome}'; followed '${edge.label || edge.id}'.`
          : `Followed '${edge.label || (edge.routing.type === 'fallback' ? 'Otherwise' : edge.id)}'.`;
      }
      checkpoint();
      const eventBytes = new TextEncoder().encode(JSON.stringify(e)).length + 1;
      if (bytes + eventBytes > (budgets.traceBytes ?? LIMITS.traceBytes)) {
        stop('TRACE_LIMIT_EXCEEDED');
        break;
      }
      // Commit the complete tentative entry together, never a partial visit or duration.
      bytes += eventBytes;
      events.push(e);
      visits.set(n.id, e.visitIndex);
      if (consume) cursors.set(n.id, cursor + 1);
      elapsed = nextElapsed;
      if (errorCode) {
        stop(errorCode);
        break;
      }
      if (n.type === 'end') {
        result.status = 'completed';
        result.businessOutcome = n.config.outcome;
        break;
      }
      current = edge.target;
    } catch (error) {
      if (error.code === 'COMPUTATION_LIMIT_EXCEEDED') {
        stop(error.code);
        break;
      }
      throw error;
    }
  }
  for (const [nodeId, seq] of Object.entries(s.taskOutcomes))
    if ((cursors.get(nodeId) ?? 0) < seq.length)
      result.warnings.push({
        code: 'UNUSED_TASK_OUTCOMES',
        nodeId,
        unused: seq.length - (cursors.get(nodeId) ?? 0),
      });
  result.metrics = {
    stepCount: events.length,
    configuredProcessingMinutes: elapsed,
    visitedNodeIds: [...visits.keys()].sort(),
    visitedEdgeIds: [...new Set(events.map((e) => e.selectedEdgeId).filter(Boolean))].sort(),
  };
  if (s.expectation && Object.keys(s.expectation).length)
    result.expectationResult = Object.entries(s.expectation).every(
      ([k, v]) => (k === 'errorCode' ? (result.termination?.code ?? null) : result[k]) === v,
    )
      ? 'passed'
      : 'failed';
  return result;
}
