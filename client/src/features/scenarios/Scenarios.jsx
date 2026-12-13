import { useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { parseScenario, validateScenario, parseOptions } from '@flowlab/domain';
import { api } from '../../api/index.js';
import { useApi, useAction, Loading, Message, Field, Empty } from '../../components/common.jsx';
export default function Scenarios() {
  const { workflowId } = useParams(),
    path = `/workflows/${workflowId}`;
  const w = useApi(path),
    versions = useApi(`${path}/versions`, { list: true }),
    scenarios = useApi(`${path}/scenarios`, { list: true });
  const [versionId, setVersionId] = useState(''),
    [form, setForm] = useState(null),
    [selection, setSelection] = useState([]),
    [mode, setMode] = useState('strict'),
    [suite, setSuite] = useState(null);
  const key = useRef(null),
    a = useAction(),
    cache = useQueryClient(),
    nav = useNavigate();
  const selectedId = versionId || versions.data?.[0]?._id;
  const version = useApi(`${path}/versions/${selectedId}`, { enabled: !!selectedId });
  const refresh = () => cache.invalidateQueries({ queryKey: [`${path}/scenarios`] });
  const execute = (s) =>
    a.act(async () => {
      if (!selectedId) throw new Error('Create a snapshot in the editor first.');
      key.current ??= { id: crypto.randomUUID(), intent: `${selectedId}:${s._id}:${mode}` };
      if (key.current.intent !== `${selectedId}:${s._id}:${mode}`)
        key.current = { id: crypto.randomUUID(), intent: `${selectedId}:${s._id}:${mode}` };
      const run = await api(`${path}/runs`, {
        method: 'POST',
        body: { versionId: selectedId, scenarioId: s._id, options: { mode, maxSteps: 200 } },
        key: key.current.id,
      });
      key.current = null;
      nav(`${path}/runs/${run._id}`);
    });
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">TEST YOUR ASSUMPTIONS</p>
          <h1>Scenarios</h1>
          <p>Typed inputs and ordered outcomes for a specific snapshot.</p>
        </div>
        <button
          className="primary"
          disabled={!version.data || !!w.data?.archivedAt}
          onClick={() =>
            setForm({
              name: 'New scenario',
              description: '',
              inputs: {},
              taskOutcomes: {},
              expectation: null,
            })
          }
        >
          New scenario
        </button>
      </div>
      <Message {...a} />
      <div className="toolbar">
        <Field label="Snapshot">
          <select
            value={selectedId || ''}
            onChange={(e) => {
              setVersionId(e.target.value);
              setForm(null);
              key.current = null;
            }}
          >
            <option value="">Choose snapshot</option>
            {versions.data?.map((v) => (
              <option key={v._id} value={v._id}>
                Revision {v.sourceDraftRevision}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Execution mode">
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              key.current = null;
            }}
          >
            <option value="strict">Strict</option>
            <option value="diagnostic">Diagnostic</option>
          </select>
        </Field>
        <button
          disabled={a.busy || !selection.length || !!w.data?.archivedAt}
          onClick={() =>
            a.act(async () => {
              if (!selectedId) throw new Error('Choose a snapshot.');
              const intent = `suite:${selectedId}:${selection.join(',')}:${mode}`;
              if (key.current?.intent !== intent) key.current = { id: crypto.randomUUID(), intent };
              const r = await api(`${path}/run-suite`, {
                method: 'POST',
                body: {
                  versionId: selectedId,
                  scenarioIds: selection,
                  options: { mode, maxSteps: 200 },
                },
                key: key.current.id,
              });
              setSuite(r);
              if (!r.partial) key.current = null;
            })
          }
        >
          Run selected suite ({selection.length}/10)
        </button>
      </div>
      {!versions.data?.length && (
        <Empty>
          Create an immutable snapshot from the editor before adding or running scenarios.
        </Empty>
      )}
      <Loading query={scenarios}>
        {(items) => (
          <div className="scenario-grid">
            <section>
              {items.map((s) => (
                <article className="card scenario" key={s._id}>
                  <label className="check">
                    <input
                      type="checkbox"
                      aria-label={`Select ${s.name}`}
                      checked={selection.includes(s._id)}
                      onChange={(e) => {
                        if (e.target.checked && selection.length >= 10) {
                          a.setError(new Error('Select at most ten scenarios.'));
                          return;
                        }
                        setSelection(
                          e.target.checked
                            ? [...selection, s._id]
                            : selection.filter((id) => id !== s._id),
                        );
                      }}
                    />
                    <strong>{s.name}</strong>
                  </label>
                  <small>Scenario revision {s.revision}</small>
                  <p>{s.description || 'No description'}</p>
                  <div className="actions">
                    <button
                      disabled={!version.data || !!w.data?.archivedAt}
                      onClick={() => setForm(structuredClone(s))}
                    >
                      Edit scenario
                    </button>
                    <button
                      disabled={a.busy || !selectedId || !!w.data?.archivedAt}
                      onClick={() => execute(s)}
                    >
                      Run scenario
                    </button>
                    <button
                      className="danger"
                      disabled={a.busy || !!w.data?.archivedAt}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Delete this scenario? Saved runs retain their original copy.',
                          )
                        )
                          a.act(async () => {
                            await api(`${path}/scenarios/${s._id}`, { method: 'DELETE' });
                            setSelection(selection.filter((id) => id !== s._id));
                            refresh();
                          });
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
              {!items.length && (
                <Empty>
                  No scenarios yet. Define the inputs and task outcomes you want to exercise.
                </Empty>
              )}
            </section>
            {form && version.data && (
              <ScenarioForm
                key={`${form._id || 'new'}:${selectedId}`}
                initial={form}
                definition={version.data.definition}
                revision={version.data.sourceDraftRevision}
                busy={a.busy}
                onCancel={() => setForm(null)}
                onSubmit={(payload) =>
                  a.act(async () => {
                    const scenario = parseScenario(payload);
                    validateScenario(version.data.definition, scenario, parseOptions());
                    await api(`${path}/scenarios${form._id ? `/${form._id}` : ''}`, {
                      method: form._id ? 'PUT' : 'POST',
                      body: form._id ? { expectedRevision: form.revision, scenario } : scenario,
                    });
                    setForm(null);
                    refresh();
                    a.setNotice('Scenario saved.');
                  })
                }
              />
            )}
          </div>
        )}
      </Loading>
      {suite && (
        <section className="card">
          <h2>Suite results {suite.partial ? '· Partial' : ''}</h2>
          <p>Coverage measures exercised paths, including stopped runs.</p>
          <p>
            Nodes {suite.coverage.nodes.visited.length}/{suite.coverage.nodes.total} (
            {suite.coverage.nodes.percent}%) · Edges {suite.coverage.edges.visited.length}/
            {suite.coverage.edges.total} ({suite.coverage.edges.percent}%)
          </p>
          <p>Unvisited nodes: {suite.coverage.nodes.unvisited.join(', ') || 'None'}</p>
          <p>Unvisited edges: {suite.coverage.edges.unvisited.join(', ') || 'None'}</p>
          <p>
            Unreachable nodes (included in denominator):{' '}
            {suite.coverage.unreachableNodeIds.join(', ') || 'None'}
          </p>
          {suite.items.map((i) => (
            <div className="issue" key={i.scenarioId}>
              <strong>
                {scenarios.data?.find((s) => s._id === i.scenarioId)?.name}: {i.status}
              </strong>
              <span>
                {i.result} {i.businessOutcome} {i.termination?.code} {i.error?.message} {i.message}
              </span>
              {i.runId && (
                <button onClick={() => nav(`${path}/runs/${i.runId}`)}>Open saved run</button>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
export function ScenarioForm({ initial, definition, revision, busy, onCancel, onSubmit }) {
  const [s, set] = useState(() => ({
    name: initial.name,
    description: initial.description,
    inputs: initial.inputs,
    taskOutcomes: initial.taskOutcomes,
    expectation: initial.expectation ?? null,
  }));
  const input = (key, value) => set({ ...s, inputs: { ...s.inputs, [key]: value } });
  const omit = (key) => {
    const inputs = { ...s.inputs };
    delete inputs[key];
    set({ ...s, inputs });
  };
  const sequence = (id, seq) => {
    const taskOutcomes = { ...s.taskOutcomes };
    if (seq === null) delete taskOutcomes[id];
    else taskOutcomes[id] = seq;
    set({ ...s, taskOutcomes });
  };
  return (
    <form
      className="card scenario-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(s);
      }}
    >
      <h2>{initial._id ? 'Edit' : 'New'} scenario</h2>
      <p>Inputs from snapshot Revision {revision}.</p>
      <Field
        label="Scenario name"
        required
        maxLength={120}
        value={s.name}
        onChange={(e) => set({ ...s, name: e.target.value })}
      />
      <Field label="Description">
        <textarea
          value={s.description}
          maxLength={2000}
          onChange={(e) => set({ ...s, description: e.target.value })}
        />
      </Field>
      {definition.inputFields.map((f) => (
        <fieldset key={f.key}>
          <legend>
            {f.label} · {f.type} {f.required ? '(required)' : ''}
          </legend>
          {!f.required && (
            <label className="check">
              <input
                type="checkbox"
                checked={Object.hasOwn(s.inputs, f.key)}
                onChange={(e) =>
                  e.target.checked
                    ? input(
                        f.key,
                        f.type === 'boolean'
                          ? false
                          : f.type === 'number'
                            ? 0
                            : f.type === 'enum'
                              ? f.options[0]
                              : '',
                      )
                    : omit(f.key)
                }
              />
              Provide value
            </label>
          )}
          {(f.required || Object.hasOwn(s.inputs, f.key)) &&
            (f.type === 'boolean' ? (
              <select
                aria-label={f.label}
                value={s.inputs[f.key] === undefined ? '' : String(s.inputs[f.key])}
                required
                onChange={(e) => input(f.key, e.target.value === 'true')}
              >
                <option value="" disabled>
                  Choose value
                </option>
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
            ) : f.type === 'enum' ? (
              <select
                aria-label={f.label}
                value={s.inputs[f.key] ?? ''}
                required
                onChange={(e) => input(f.key, e.target.value)}
              >
                <option value="" disabled>
                  Choose value
                </option>
                {f.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input
                aria-label={f.label}
                type={f.type === 'number' ? 'number' : 'text'}
                step={f.integer ? '1' : 'any'}
                min={f.min}
                max={f.max}
                minLength={f.minLength}
                maxLength={f.maxLength ?? 2000}
                required={f.required}
                value={s.inputs[f.key] ?? ''}
                onChange={(e) => {
                  if (e.target.value === '' && f.type === 'number') omit(f.key);
                  else input(f.key, f.type === 'number' ? Number(e.target.value) : e.target.value);
                }}
              />
            ))}
        </fieldset>
      ))}
      <h3>Task outcome sequences</h3>
      <p className="muted">
        Each visit consumes the next entry. Single-outcome tasks run automatically when no sequence
        is supplied.
      </p>
      {definition.nodes
        .filter((n) => n.type === 'task')
        .map((n) => {
          const seq = s.taskOutcomes[n.id];
          return (
            <fieldset key={n.id}>
              <legend>{n.label}</legend>
              <label className="check">
                <input
                  type="checkbox"
                  checked={seq !== undefined}
                  onChange={(e) => sequence(n.id, e.target.checked ? [] : null)}
                />
                Supply ordered sequence
              </label>
              {seq?.map((o, i) => (
                <div className="inline" key={i}>
                  <span>Visit {i + 1}</span>
                  <select
                    aria-label={`${n.label} visit ${i + 1}`}
                    value={o}
                    onChange={(e) =>
                      sequence(
                        n.id,
                        seq.map((v, j) => (j === i ? e.target.value : v)),
                      )
                    }
                  >
                    {n.config.outcomes.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() => {
                      const next = [...seq];
                      [next[i - 1], next[i]] = [next[i], next[i - 1]];
                      sequence(n.id, next);
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sequence(
                        n.id,
                        seq.filter((_, j) => j !== i),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              {seq && (
                <button
                  type="button"
                  disabled={seq.length >= 200 || !n.config.outcomes.length}
                  onClick={() => sequence(n.id, [...seq, n.config.outcomes[0]])}
                >
                  Add visit outcome
                </button>
              )}
            </fieldset>
          );
        })}
      <label className="check">
        <input
          type="checkbox"
          checked={!!s.expectation}
          onChange={(e) =>
            set({ ...s, expectation: e.target.checked ? { status: 'completed' } : null })
          }
        />
        Assert expected result
      </label>
      {s.expectation && (
        <>
          <Field label="Expected status">
            <select
              value={s.expectation.status || ''}
              onChange={(e) =>
                set({ ...s, expectation: { ...s.expectation, status: e.target.value } })
              }
            >
              <option value="completed">Completed</option>
              <option value="stopped">Stopped</option>
            </select>
          </Field>
          {['businessOutcome', 'errorCode'].map((k) => (
            <Field
              key={k}
              label={`Expected ${k} (blank means null)`}
              value={s.expectation[k] ?? ''}
              onChange={(e) =>
                set({ ...s, expectation: { ...s.expectation, [k]: e.target.value || null } })
              }
            />
          ))}
        </>
      )}
      <div className="actions">
        <button className="primary" disabled={busy}>
          Save scenario
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
