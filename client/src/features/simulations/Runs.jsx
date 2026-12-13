import { useReplay } from '../../stores/replay.js';
import { useState, useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { compareRuns } from '@flowlab/domain';
import { api, download } from '../../api/index.js';
import { useApi, useAction, Loading, Message, Field, Empty } from '../../components/common.jsx';
import { Graph } from '../editor/Graph.jsx';
export function Result({ run }) {
  return (
    <span className={`result ${run.status === 'stopped' ? 'stopped' : 'completed'}`}>
      {run.status === 'completed'
        ? `Completed — ${run.businessOutcome}`
        : `Stopped — ${run.termination?.code}`}
    </span>
  );
}
export function Runs() {
  const { workflowId } = useParams(),
    path = `/workflows/${workflowId}`;
  const q = useApi(`${path}/runs`, { list: true });
  const [selected, setSelected] = useState([]);
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">IMMUTABLE EXECUTION RECORDS</p>
          <h1>Run history</h1>
        </div>
        {selected.length === 2 && (
          <Link
            className="button primary"
            to={`${path}/compare?left=${selected[0]}&right=${selected[1]}`}
          >
            Compare two runs
          </Link>
        )}
      </div>
      <p>Select two runs to compare assumptions, routes and results.</p>
      <Loading query={q}>
        {(runs) =>
          runs.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Select</th>
                    <th>Scenario</th>
                    <th>Result</th>
                    <th>Expectation</th>
                    <th>Processing</th>
                    <th>Saved</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r._id}>
                      <td>
                        <input
                          aria-label={`Select run ${r._id}`}
                          type="checkbox"
                          checked={selected.includes(r._id)}
                          disabled={selected.length === 2 && !selected.includes(r._id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, r._id]
                                : selected.filter((id) => id !== r._id),
                            )
                          }
                        />
                      </td>
                      <td>
                        <Link to={`${path}/runs/${r._id}`}>{r.scenarioSnapshot.name}</Link>
                        <small>Scenario revision {r.scenarioSnapshot.revision}</small>
                      </td>
                      <td>
                        <Result run={r} />
                      </td>
                      <td>{r.expectationResult}</td>
                      <td>{r.metrics.configuredProcessingMinutes} min</td>
                      <td>{new Date(r.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No saved runs yet. Choose a snapshot and scenario to execute.</Empty>
          )
        }
      </Loading>
    </>
  );
}
export function RunDetail() {
  const { workflowId, runId } = useParams(),
    path = `/workflows/${workflowId}`;
  const q = useApi(`${path}/runs/${runId}`),
    a = useAction();
  const v = useApi(`${path}/versions/${q.data?.versionId}`, { enabled: !!q.data });
  const { cursor, setCursor, playing, setPlaying } = useReplay();
  useEffect(() => {
    setCursor(0);
    setPlaying(false);
  }, [runId]);
  useEffect(() => {
    const opened = [];
    const before = () =>
      document.querySelectorAll('.print-open').forEach((d) => {
        if (!d.open) {
          opened.push(d);
          d.open = true;
        }
      });
    const after = () => {
      opened.splice(0).forEach((d) => {
        d.open = false;
      });
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    const interval = setInterval(
      () =>
        setCursor((c) => {
          if (c >= (q.data?.events.length ?? 1) - 1) {
            setPlaying(false);
            return c;
          }
          return c + 1;
        }),
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1600 : 850,
    );
    return () => clearInterval(interval);
  }, [playing, q.data?.events.length]);
  return (
    <Loading query={q}>
      {(run) => (
        <>
          <div className="page-title">
            <div>
              <p className="eyebrow">SAVED RUN · ENGINE {run.engineVersion}</p>
              <h1>{run.scenarioSnapshot.name}</h1>
              <Result run={run} />
            </div>
            <div className="actions">
              <button onClick={() => window.print()}>Print report</button>
              <button
                disabled={a.busy}
                onClick={() =>
                  a.act(async () => {
                    if (window.confirm('Run report includes your sample input data. Download it?'))
                      download(
                        'flowlab-run-report.json',
                        await api(`${path}/runs/${runId}/export`),
                      );
                  })
                }
              >
                Export run report
              </button>
            </div>
          </div>
          <Message {...a} />
          <div className="metrics">
            <div>
              <small>Snapshot</small>
              <strong>Revision {v.data?.sourceDraftRevision ?? '…'}</strong>
            </div>
            <div>
              <small>Scenario</small>
              <strong>Revision {run.scenarioSnapshot.revision}</strong>
            </div>
            <div>
              <small>Mode · steps</small>
              <strong>
                {run.options.mode} · {run.metrics.stepCount}/{run.options.maxSteps}
              </strong>
            </div>
            <div>
              <small>Configured processing time</small>
              <strong>{run.metrics.configuredProcessingMinutes} minutes</strong>
            </div>
            <div>
              <small>Expectation</small>
              <strong>{run.expectationResult}</strong>
            </div>
          </div>
          <p className="muted">
            Configured processing time includes each attempted task visit, even when outcome data is
            missing. It excludes queues, calendars and real elapsed time.
          </p>
          <p className="mono hash">Snapshot SHA-256: {run.snapshotHash}</p>
          {run.termination && (
            <div className="error">
              <strong>{run.termination.code}</strong> · {run.termination.message}
            </div>
          )}
          <div className="replay-controls actions">
            <button
              onClick={() => {
                setPlaying(false);
                setCursor(0);
              }}
            >
              Restart
            </button>
            <button
              disabled={cursor === 0}
              onClick={() => {
                setPlaying(false);
                setCursor(Math.max(0, cursor - 1));
              }}
            >
              Previous
            </button>
            <button disabled={!run.events.length} onClick={() => setPlaying(!playing)}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              disabled={cursor >= run.events.length - 1}
              onClick={() => {
                setPlaying(false);
                setCursor(Math.min(run.events.length - 1, cursor + 1));
              }}
            >
              Next
            </button>
            <span>
              Event {run.events.length ? cursor + 1 : 0} of {run.events.length}
            </span>
          </div>
          <div className="replay-grid">
            <Loading query={v}>
              {(version) => (
                <Graph
                  definition={version.definition}
                  readOnly
                  currentId={run.events[cursor]?.nodeId}
                  visitedNodes={run.events.slice(0, cursor + 1).map((e) => e.nodeId)}
                  visitedEdges={run.events.slice(0, cursor + 1).map((e) => e.selectedEdgeId)}
                  onSelect={(s) => {
                    if (s?.kind === 'node') {
                      const index = run.events.findIndex((e) => e.nodeId === s.id);
                      if (index >= 0) {
                        setPlaying(false);
                        setCursor(index);
                      }
                    }
                  }}
                />
              )}
            </Loading>
            <section className="trace">
              <h2>Recorded trace</h2>
              {!run.events.length && (
                <p>No node entries were committed before the execution limit.</p>
              )}
              {run.events.map((e, i) => (
                <button
                  className={`trace-event ${i === cursor ? 'current' : ''}`}
                  aria-current={i === cursor ? 'step' : undefined}
                  key={e.stepIndex}
                  onClick={() => {
                    setPlaying(false);
                    setCursor(i);
                  }}
                >
                  <span className="step">{e.stepIndex}</span>
                  <div>
                    <strong>{e.nodeLabel}</strong>
                    <small>
                      {e.nodeType} · visit {e.visitIndex} · {e.eventStatus}
                    </small>
                    <p>{e.message}</p>
                  </div>
                </button>
              ))}
            </section>
          </div>
          {run.events[cursor] && (
            <section className="card event-inspection">
              <h2>
                Event {cursor + 1} · {run.events[cursor].nodeLabel}
              </h2>
              <p>{run.events[cursor].message}</p>
              <p>
                Processing: {run.events[cursor].elapsedMinutesBefore} →{' '}
                {run.events[cursor].elapsedMinutesAfter} minutes
              </p>
              {run.events[cursor].evaluatedRules.map((rule) => (
                <div className="issue" key={rule.edgeId}>
                  <strong>
                    {rule.edgeId}: {rule.result ? 'true' : 'false'}
                  </strong>
                  <RuleExplanation rule={rule} />
                </div>
              ))}
            </section>
          )}
          <details className="card print-open">
            <summary>Resolved assumptions and validation</summary>
            <h3>Saved scenario inputs</h3>
            <pre>{JSON.stringify(run.scenarioSnapshot.inputs, null, 2)}</pre>
            <h3>Saved outcome sequences</h3>
            <pre>{JSON.stringify(run.scenarioSnapshot.taskOutcomes, null, 2)}</pre>
            <h3>Options</h3>
            <pre>{JSON.stringify(run.options, null, 2)}</pre>
            <h3>Recorded decision explanations</h3>
            {run.events
              .filter((e) => e.evaluatedRules.length)
              .map((e) => (
                <section key={e.stepIndex}>
                  <h4>
                    Event {e.stepIndex}: {e.nodeLabel} (visit {e.visitIndex})
                  </h4>
                  {e.evaluatedRules.map((rule) => (
                    <div key={rule.edgeId}>
                      <strong>
                        {rule.edgeId}: {String(rule.result)}
                      </strong>
                      <RuleExplanation rule={rule} />
                    </div>
                  ))}
                </section>
              ))}
            {run.validationReport.issues.map((i, index) => (
              <p key={index}>
                {i.severity}: {i.code} · {i.message}
              </p>
            ))}
            {run.warnings.map((w, i) => (
              <p key={i}>
                Warning: {w.code} · {w.nodeId} · {w.unused} unused entries
              </p>
            ))}
          </details>
        </>
      )}
    </Loading>
  );
}
function RuleExplanation({ rule }) {
  return rule.kind === 'group' ? (
    <div>
      <p>
        {rule.operator.toUpperCase()}: {String(rule.result)}
      </p>
      {rule.children.map((c, i) => (
        <RuleExplanation key={i} rule={c} />
      ))}
    </div>
  ) : (
    <p>
      {rule.field} {rule.operator}{' '}
      {Object.hasOwn(rule, 'expected') ? JSON.stringify(rule.expected) : ''} → {String(rule.result)}{' '}
      {rule.exists ? '' : '(input absent or null)'}
    </p>
  );
}
export function Versions() {
  const { workflowId } = useParams(),
    path = `/workflows/${workflowId}`;
  const q = useApi(`${path}/versions`, { list: true }),
    a = useAction();
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">EXACT DRAFT CAPTURES</p>
          <h1>Snapshots</h1>
          <p>Revision labels refer to captured draft revisions. Saved snapshots never change.</p>
        </div>
      </div>
      <Message {...a} />
      <Loading query={q}>
        {(versions) =>
          versions.length ? (
            <div className="cards">
              {versions.map((v) => (
                <article className="card" key={v._id}>
                  <h2>Revision {v.sourceDraftRevision}</h2>
                  <small>{new Date(v.createdAt).toLocaleString()}</small>
                  <p>
                    {v.validationReport.errorCount} errors · {v.validationReport.warningCount}{' '}
                    warnings
                  </p>
                  <p className="mono hash">{v.snapshotHash}</p>
                  <button
                    onClick={() =>
                      a.act(async () =>
                        download(
                          `flowlab-revision-${v.sourceDraftRevision}.json`,
                          await api(`${path}/versions/${v._id}/export`),
                        ),
                      )
                    }
                  >
                    Export workflow JSON
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <Empty>Create a snapshot from the editor to capture an exact revision.</Empty>
          )
        }
      </Loading>
    </>
  );
}
export function Compare() {
  const { workflowId } = useParams(),
    [params] = useSearchParams(),
    path = `/workflows/${workflowId}`;
  const left = useApi(`${path}/runs/${params.get('left')}`),
    right = useApi(`${path}/runs/${params.get('right')}`);
  return (
    <>
      <h1>Compare saved runs</h1>
      <Loading query={left}>
        {(l) => (
          <Loading query={right}>
            {(r) => {
              const c = compareRuns(l, r);
              return (
                <>
                  <div className="card">
                    <h2>Changed assumptions</h2>
                    <p>{c.changedAssumptions.join(', ') || 'None'}</p>
                    {c.engineVersionChanged && (
                      <p className="error">
                        Engine versions differ. Account for changed semantics before attributing
                        results to the workflow.
                      </p>
                    )}
                    <p>
                      Workflow snapshot {c.workflowChanged ? 'changed' : 'unchanged'} · First route
                      divergence: {c.firstDivergence ? `event ${c.firstDivergence}` : 'none'}
                    </p>
                    <p>
                      A changed result is only an asserted regression when its expectation fails.
                    </p>
                  </div>
                  <div className="comparison">
                    {[l, r].map((run, i) => (
                      <article className="card" key={i}>
                        <h2>
                          {i ? 'Right' : 'Left'} · {run.scenarioSnapshot.name}
                        </h2>
                        <Link to={`${path}/runs/${run._id}`}>Open recorded run</Link>
                        <p>
                          <Result run={run} />
                        </p>
                        <p>
                          Engine {run.engineVersion} · Scenario revision{' '}
                          {run.scenarioSnapshot.revision}
                        </p>
                        <p>
                          Configured processing time: {run.metrics.configuredProcessingMinutes}{' '}
                          minutes
                        </p>
                        <p>Expectation: {run.expectationResult}</p>
                        <h3>Inputs</h3>
                        <pre>{JSON.stringify(run.scenarioSnapshot.inputs, null, 2)}</pre>
                        <h3>Outcome sequences</h3>
                        <pre>{JSON.stringify(run.scenarioSnapshot.taskOutcomes, null, 2)}</pre>
                        <h3>Options</h3>
                        <pre>{JSON.stringify(run.options, null, 2)}</pre>
                        <h3>Route</h3>
                        <ol>
                          {run.events.map((e) => (
                            <li
                              className={e.stepIndex === c.firstDivergence ? 'divergence' : ''}
                              key={e.stepIndex}
                            >
                              {e.nodeLabel} ({e.nodeId}) → {e.selectedEdgeId || e.eventStatus}
                            </li>
                          ))}
                        </ol>
                      </article>
                    ))}
                  </div>
                </>
              );
            }}
          </Loading>
        )}
      </Loading>
    </>
  );
}
