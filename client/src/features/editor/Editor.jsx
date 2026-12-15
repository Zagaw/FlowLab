import { useEffect, useState, useRef } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { validateWorkflow, exportWorkflow } from '@flowlab/domain';
import { api, download } from '../../api/index.js';
import { Field, Message, Loading, useApi, useAction } from '../../components/common.jsx';
import { useEditor } from '../../stores/editor.js';
import { Graph } from './Graph.jsx';
import { Inspector, defaultRoute } from './Inspector.jsx';
import { SchemaEditor } from './SchemaEditor.jsx';
export default function Editor() {
  const { workflowId } = useParams();
  const path = `/workflows/${workflowId}`;
  const q = useApi(path);
  const scenarios = useApi(`${path}/scenarios`, { list: true });
  const store = useEditor();
  const a = useAction();
  const nav = useNavigate(),
    cache = useQueryClient();
  const [panel, setPanel] = useState('inspector'),
    [scenarioId, setScenarioId] = useState(''),
    [mode, setMode] = useState('strict');
  // Keep incomplete text out of the contract-safe domain definition while editing.
  const [nameInput, setNameInput] = useState(null);
  const workflowName = nameInput ?? store.definition?.name ?? '';
  const hasUnfinishedName = nameInput !== null && nameInput !== store.definition?.name;
  const nameIsEmpty = workflowName.length === 0;
  useEffect(() => {
    setNameInput(null);
  }, [store.definition?.name]);
  const runIntent = useRef(null);
  useEffect(() => {
    runIntent.current = null;
  }, [store.definition, scenarioId, mode]);
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  useEffect(() => {
    if (q.data) {
      store.load(q.data);
      setNameInput(null);
    }
  }, [q.data?._id]);
  useEffect(() => {
    const before = (e) => {
      if (useEditor.getState().dirty || useEditor.getState().pendingEdits || hasUnfinishedName) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [hasUnfinishedName]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (store.dirty || store.pendingEdits || hasUnfinishedName) &&
      currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (
        window.confirm(
          'Leave with unsaved changes? Download your local draft first if you need it.',
        )
      )
        blocker.proceed();
      else blocker.reset();
    }
  }, [blocker.state]);
  const edit = (fn) => {
    try {
      store.edit(fn);
      a.setError(null);
    } catch (e) {
      a.setError(e);
    }
  };
  const requireName = () => {
    if (nameIsEmpty) throw new Error('Workflow name is required. Enter a name before continuing.');
  };
  const save = async () => {
    requireName();
    const state = useEditor.getState();
    if (state.pendingEdits)
      throw new Error('Apply or cancel unfinished inspector/schema edits before saving.');
    state.status('Saving');
    try {
      const w = await api(`${path}/draft`, {
        method: 'PUT',
        body: { expectedRevision: state.revision, definition: state.definition },
      });
      state.acknowledge(w);
      cache.setQueryData([path], w);
      return w;
    } catch (e) {
      state.status(e.code === 'REVISION_CONFLICT' ? 'Conflict' : 'Failed');
      throw e;
    }
  };
  const snapshot = async () => {
    requireName();
    const state = useEditor.getState();
    if (state.pendingEdits)
      throw new Error(
        'Apply or cancel unfinished inspector/schema edits before creating a snapshot.',
      );
    const w = state.dirty ? await save() : { draftRevision: state.revision };
    return api(`${path}/versions`, { method: 'POST', body: { expectedRevision: w.draftRevision } });
  };
  const run = () =>
    a.act(async () => {
      if (!scenarioId) throw new Error('Select a saved scenario first.');
      if (!runIntent.current) {
        const v = await snapshot();
        runIntent.current = {
          key: crypto.randomUUID(),
          body: { versionId: v._id, scenarioId, options: { mode, maxSteps: 200 } },
        };
      }
      const r = await api(`${path}/runs`, {
        method: 'POST',
        body: runIntent.current.body,
        key: runIntent.current.key,
      });
      runIntent.current = null;
      a.setNotice('Run saved.');
      nav(`${path}/runs/${r._id}`);
    });
  const addNode = (type) => {
    const id = crypto.randomUUID();
    edit((d) =>
      d.nodes.push({
        id,
        type,
        label: { start: 'Start', task: 'New task', decision: 'New decision', end: 'Completed' }[
          type
        ],
        position: {
          x: 100 + (d.nodes.length % 3) * 250,
          y: 80 + Math.floor(d.nodes.length / 3) * 150,
        },
        config:
          type === 'task'
            ? { roleId: '', outcomes: ['completed'], durationMinutes: 0 }
            : type === 'end'
              ? { outcome: 'completed' }
              : {},
      }),
    );
    store.select({ kind: 'node', id });
    setPanel('inspector');
  };
  const connect = ({ source, target, sourceHandle }) => {
    const d = useEditor.getState().definition,
      n = d.nodes.find((n) => n.id === source),
      t = d.nodes.find((n) => n.id === target);
    if (!n || !t || n.type === 'end' || t.type === 'start') {
      a.setError(new Error('Connect from a non-end node to a non-start node.'));
      return;
    }
    const id = crypto.randomUUID();
    edit((d) =>
      d.edges.push({
        id,
        source,
        target,
        label: '',
        routing: defaultRoute(n, d.inputFields, sourceHandle),
      }),
    );
    store.select({ kind: 'edge', id });
    setPanel('inspector');
  };
  return (
    <Loading query={q}>
      {(w) =>
        !store.definition ? (
          <p>Opening editor…</p>
        ) : (
          <>
            <div className="page-title">
              <div>
                <p className="eyebrow">DESIGN STUDIO · REVISION {store.revision}</p>
                <h1>{workflowName || 'Name your workflow'}</h1>
                <span
                  role="status"
                  className={`save-state ${store.dirty || hasUnfinishedName ? 'unsaved' : ''}`}
                >
                  {hasUnfinishedName ? 'Unsaved' : store.saveState}
                </span>
                {w.archivedAt && <strong> · Archived, read only</strong>}
              </div>
              <div className="actions">
                <button disabled={a.busy || !!w.archivedAt} onClick={() => a.act(save)}>
                  Save
                </button>
                <button
                  disabled={a.busy}
                  onClick={() =>
                    a.act(async () => {
                      requireName();
                      const report = await api(`${path}/validate`, {
                        method: 'POST',
                        body: { definition: store.definition },
                      });
                      a.setNotice(
                        `Validation: ${report.errorCount} errors, ${report.warningCount} warnings.`,
                      );
                      setPanel('validation');
                    })
                  }
                >
                  Validate
                </button>
                <button
                  disabled={a.busy || !!w.archivedAt}
                  onClick={() =>
                    a.act(async () => {
                      const v = await snapshot();
                      a.setNotice(`Snapshot Revision ${v.sourceDraftRevision} saved.`);
                    })
                  }
                >
                  Create snapshot
                </button>
              </div>
            </div>
            <Message error={a.error} notice={a.notice} />
            {store.saveState === 'Conflict' && (
              <div className="error">
                Your local work is preserved.{' '}
                <button
                  onClick={() =>
                    download('flowlab-local-draft.json', exportWorkflow(store.definition))
                  }
                >
                  Download local copy
                </button>
                <button
                  onClick={() =>
                    a.act(async () => {
                      if (
                        window.confirm('Reload the server draft and discard these local edits?')
                      ) {
                        const latest = await api(path);
                        store.load(latest);
                        setNameInput(null);
                        cache.setQueryData([path], latest);
                      }
                    })
                  }
                >
                  Reload server draft
                </button>
              </div>
            )}
            <fieldset disabled={a.busy || !!w.archivedAt} className="editor-fieldset">
              <div className="toolbar">
                <span>Add node</span>
                {['start', 'task', 'decision', 'end'].map((type) => (
                  <button key={type} onClick={() => addNode(type)}>
                    + {type}
                  </button>
                ))}
                <span className="spacer" />
                <button disabled={!store.past.length} onClick={store.undo}>
                  Undo
                </button>
                <button disabled={!store.future.length} onClick={store.redo}>
                  Redo
                </button>
                <button onClick={() => setPanel('schema')}>Inputs & roles</button>
              </div>
              <div className="editor-grid">
                <section>
                  <Graph
                    definition={store.definition}
                    selection={store.selection}
                    onSelect={store.select}
                    onConnect={connect}
                    onMove={store.move}
                    onDragStart={store.beginDrag}
                    readOnly={!!w.archivedAt}
                  />
                  <details className="card">
                    <summary>Accessible node & connection list</summary>
                    <h3>Nodes</h3>
                    {store.definition.nodes.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => {
                          store.select({ kind: 'node', id: n.id });
                          setPanel('inspector');
                        }}
                      >
                        {n.type}: {n.label}
                      </button>
                    ))}
                    <h3>Connections</h3>
                    {store.definition.edges.map((e) => (
                      <button
                        key={e.id}
                        onClick={() => {
                          store.select({ kind: 'edge', id: e.id });
                          setPanel('inspector');
                        }}
                      >
                        {e.label || e.routing.type} ·{' '}
                        {store.definition.nodes.find((n) => n.id === e.source)?.label} →{' '}
                        {store.definition.nodes.find((n) => n.id === e.target)?.label}
                      </button>
                    ))}
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        e.preventDefault();
                        connect({ source: from, target: to });
                      }}
                    >
                      <Field label="Connect from">
                        <select value={from} onChange={(e) => setFrom(e.target.value)} required>
                          <option value="">Choose node</option>
                          {store.definition.nodes
                            .filter((n) => n.type !== 'end')
                            .map((n) => (
                              <option value={n.id} key={n.id}>
                                {n.label}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Field label="Connect to">
                        <select value={to} onChange={(e) => setTo(e.target.value)} required>
                          <option value="">Choose node</option>
                          {store.definition.nodes
                            .filter((n) => n.type !== 'start')
                            .map((n) => (
                              <option value={n.id} key={n.id}>
                                {n.label}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <button>Add connection</button>
                    </form>
                  </details>
                </section>
                <aside className="inspector">
                  <div className="tabs">
                    {['inspector', 'schema', 'validation'].map((p) => (
                      <button key={p} aria-pressed={panel === p} onClick={() => setPanel(p)}>
                        {p}
                      </button>
                    ))}
                  </div>
                  {panel === 'inspector' && (
                    <>
                      <Field
                        label="Workflow name"
                        value={workflowName}
                        maxLength={120}
                        required
                        aria-invalid={nameIsEmpty || undefined}
                        aria-describedby={nameIsEmpty ? 'workflow-name-error' : undefined}
                        onChange={(e) => {
                          const name = e.target.value;
                          setNameInput(name);
                          if (name)
                            edit((d) => {
                              d.name = name;
                            });
                          else a.setError(null);
                        }}
                      />
                      {nameIsEmpty && (
                        <small id="workflow-name-error" className="field-error">
                          Workflow name is required.
                        </small>
                      )}
                      <Field label="Description">
                        <textarea
                          value={store.definition.description}
                          maxLength={2000}
                          onChange={(e) =>
                            edit((d) => {
                              d.description = e.target.value;
                            })
                          }
                        />
                      </Field>
                      <Inspector
                        definition={store.definition}
                        selection={store.selection}
                        onError={a.setError}
                        onNotice={a.setNotice}
                      />
                    </>
                  )}
                  {panel === 'schema' && <SchemaEditor onError={a.setError} />}{' '}
                  {panel === 'validation' && (
                    <Issues definition={store.definition} onSelect={store.select} />
                  )}
                </aside>
              </div>
            </fieldset>
            <div className="run-bar card">
              <div>
                <strong>Run current design</strong>
                <small>Save → snapshot → authoritative server execution</small>
              </div>
              <Field label="Scenario">
                <select
                  value={scenarioId}
                  onChange={(e) => {
                    setScenarioId(e.target.value);
                    runIntent.current = null;
                  }}
                >
                  <option value="">Select saved scenario</option>
                  {scenarios.data?.map((s) => (
                    <option value={s._id} key={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Mode">
                <select
                  value={mode}
                  onChange={(e) => {
                    setMode(e.target.value);
                    runIntent.current = null;
                  }}
                >
                  <option value="strict">Strict</option>
                  <option value="diagnostic">Diagnostic</option>
                </select>
              </Field>
              <button className="primary" disabled={a.busy || !!w.archivedAt} onClick={run}>
                {a.busy ? 'Working…' : runIntent.current ? 'Retry same run' : 'Run current design'}
              </button>
            </div>
          </>
        )
      }
    </Loading>
  );
}
export function Issues({ definition, onSelect }) {
  const report = validateWorkflow(definition);
  return (
    <>
      <h3>Validation</h3>
      <p>
        {report.errorCount} errors · {report.warningCount} warnings
      </p>
      <p>
        Strict: {report.canRunStrict ? 'ready' : 'blocked'} · Diagnostic:{' '}
        {report.canRunDiagnostic ? 'ready' : 'blocked'}
      </p>
      {report.issues.map((i, index) => (
        <button
          className={`issue ${i.severity}`}
          key={index}
          onClick={() =>
            onSelect(
              i.edgeId
                ? { kind: 'edge', id: i.edgeId }
                : i.nodeId
                  ? { kind: 'node', id: i.nodeId }
                  : null,
            )
          }
        >
          <strong>{i.code}</strong>
          <span>{i.message}</span>
          <small>{i.suggestion}</small>
        </button>
      ))}
      {!report.issues.length && <p className="notice">The design passes workflow validation.</p>}
    </>
  );
}
