import { useState } from 'react';
import { Field } from '../../components/common.jsx';
import { RuleEditor, newPredicate } from './RuleEditor.jsx';
import { useEditor } from '../../stores/editor.js';
export function defaultRoute(source, fields, handle) {
  return source.type === 'start'
    ? { type: 'always' }
    : source.type === 'task'
      ? {
          type: 'outcome',
          outcome: handle?.startsWith('outcome:')
            ? handle.slice(8)
            : source.config.outcomes[0] || 'completed',
        }
      : handle === 'fallback' || !fields.length
        ? { type: 'fallback' }
        : { type: 'condition', condition: newPredicate(fields) };
}
export function Inspector({ definition, selection, onError, onNotice }) {
  const edit = useEditor((s) => s.edit),
    select = useEditor((s) => s.select);
  if (!selection)
    return (
      <p className="muted">
        Select a node or connection to configure it. You can also use the text list below the
        canvas.
      </p>
    );
  const item = definition[selection.kind === 'node' ? 'nodes' : 'edges'].find(
    (n) => n.id === selection.id,
  );
  if (!item) return <p>Select an element.</p>;
  const remove = () => {
    if (
      selection.kind === 'node' &&
      definition.edges.some((e) => e.source === item.id || e.target === item.id) &&
      !window.confirm('Delete this node and all its connections?')
    )
      return;
    edit((d) => {
      if (selection.kind === 'node') {
        d.nodes = d.nodes.filter((n) => n.id !== item.id);
        d.edges = d.edges.filter((e) => e.source !== item.id && e.target !== item.id);
      } else d.edges = d.edges.filter((e) => e.id !== item.id);
    });
    select(null);
  };
  return (
    <>
      <h3>{selection.kind === 'node' ? 'Node' : 'Connection'} inspector</h3>
      <small className="mono">{item.id}</small>
      {selection.kind === 'node' ? (
        <NodeForm
          key={`${item.id}:${JSON.stringify(item)}`}
          item={item}
          definition={definition}
          onError={onError}
          onNotice={onNotice}
        />
      ) : (
        <EdgeForm
          key={`${item.id}:${JSON.stringify(item)}`}
          item={item}
          definition={definition}
          onError={onError}
        />
      )}
      <div className="actions">
        {selection.kind === 'node' && (
          <button
            onClick={() => {
              const id = crypto.randomUUID();
              edit((d) =>
                d.nodes.push({
                  ...structuredClone(item),
                  id,
                  label: `${item.label.slice(0, 110)} copy`,
                  position: { x: item.position.x + 50, y: item.position.y + 50 },
                }),
              );
              select({ kind: 'node', id });
            }}
          >
            Duplicate node
          </button>
        )}
        <button className="danger" onClick={remove}>
          Delete {selection.kind}
        </button>
      </div>
    </>
  );
}
function NodeForm({ item, definition, onError, onNotice }) {
  const [form, setForm] = useState(structuredClone(item));
  const [rows, setRows] = useState(
    (item.config.outcomes ?? []).map((value) => ({ original: value, value })),
  );
  const outcomes = rows.map((r) => r.value);
  const setOutcomes = (values) =>
    setRows(values.map((value, i) => ({ original: rows[i]?.original ?? null, value })));
  const edit = useEditor((s) => s.edit);
  const config = (key, value) => setForm({ ...form, config: { ...form.config, [key]: value } });
  const submit = (e) => {
    e.preventDefault();
    try {
      let next = structuredClone(form);
      if (item.type === 'task') {
        const removed = item.config.outcomes.filter(
          (o) => !rows.some((r) => r.original === o && r.value === o),
        );
        const affected = definition.edges.filter(
          (e) =>
            e.source === item.id &&
            e.routing.type === 'outcome' &&
            removed.includes(e.routing.outcome),
        );
        if (
          affected.length &&
          !window.confirm(
            'Outcome changes affect connected routes. Rename routes by matching row, and remove routes for deleted rows? Saved scenarios need compatibility review.',
          )
        )
          return;
        next.config.outcomes = outcomes;
        edit((d) => {
          d.nodes = d.nodes.map((n) => (n.id === item.id ? next : n));
          d.edges = d.edges.flatMap((e) => {
            if (e.source !== item.id || e.routing.type !== 'outcome') return [e];
            if (!item.config.outcomes.includes(e.routing.outcome)) return [e];
            const row = rows.find((r) => r.original === e.routing.outcome);
            return row ? [{ ...e, routing: { type: 'outcome', outcome: row.value } }] : [];
          });
        });
        if (removed.length)
          onNotice(
            'Outcome routes updated. Review saved scenario sequences before running this revision.',
          );
      } else
        edit((d) => {
          d.nodes = d.nodes.map((n) => (n.id === item.id ? next : n));
        });
      useEditor.getState().setPending(false);
      onError(null);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <form onChange={() => useEditor.getState().setPending(true)} onSubmit={submit}>
      <Field
        label="Node label"
        value={form.label}
        maxLength={120}
        required
        onChange={(e) => setForm({ ...form, label: e.target.value })}
      />
      {form.type === 'task' && (
        <>
          <Field label="Business role">
            <select value={form.config.roleId} onChange={(e) => config('roleId', e.target.value)}>
              <option value="">Choose role</option>
              {definition.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Duration (minutes)"
            type="number"
            min="0"
            max="1000000"
            value={form.config.durationMinutes}
            onChange={(e) => config('durationMinutes', Number(e.target.value))}
          />
          <fieldset>
            <legend>Declared outcomes</legend>
            {outcomes.map((o, i) => (
              <div className="inline" key={i}>
                <input
                  aria-label={`Outcome ${i + 1}`}
                  value={o}
                  required
                  maxLength={120}
                  onChange={(e) =>
                    setOutcomes(outcomes.map((v, j) => (j === i ? e.target.value : v)))
                  }
                />
                <button type="button" onClick={() => setRows(rows.filter((_, j) => i !== j))}>
                  Remove
                </button>
              </div>
            ))}
            {outcomes.length < 10 && (
              <button type="button" onClick={() => setOutcomes([...outcomes, ''])}>
                Add outcome
              </button>
            )}
          </fieldset>
        </>
      )}
      {form.type === 'end' && (
        <Field
          label="Business outcome"
          value={form.config.outcome}
          maxLength={120}
          required
          onChange={(e) => config('outcome', e.target.value)}
        />
      )}
      <button type="submit">Apply node</button>
      <button
        type="button"
        onClick={() => {
          setForm(structuredClone(item));
          setRows((item.config.outcomes ?? []).map((value) => ({ original: value, value })));
          useEditor.getState().setPending(false);
        }}
      >
        Cancel node edits
      </button>
    </form>
  );
}
function EdgeForm({ item, definition, onError }) {
  const [form, setForm] = useState(structuredClone(item));
  const edit = useEditor((s) => s.edit);
  const source = definition.nodes.find((n) => n.id === form.source);
  const choices = {
    start: ['always'],
    task: ['outcome'],
    decision: definition.inputFields.length ? ['condition', 'fallback'] : ['fallback'],
    end: [],
  }[source.type];
  return (
    <form
      onChange={() => useEditor.getState().setPending(true)}
      onSubmit={(e) => {
        e.preventDefault();
        try {
          edit((d) => {
            d.edges = d.edges.map((v) => (v.id === item.id ? form : v));
          });
          useEditor.getState().setPending(false);
          onError(null);
        } catch (e) {
          onError(e);
        }
      }}
    >
      <Field
        label="Connection label"
        value={form.label}
        maxLength={120}
        onChange={(e) => setForm({ ...form, label: e.target.value })}
      />
      <Field label="From">
        <select
          value={form.source}
          onChange={(e) => {
            const n = definition.nodes.find((n) => n.id === e.target.value);
            setForm({ ...form, source: n.id, routing: defaultRoute(n, definition.inputFields) });
          }}
        >
          {definition.nodes
            .filter((n) => n.type !== 'end')
            .map((n) => (
              <option value={n.id} key={n.id}>
                {n.label}
              </option>
            ))}
        </select>
      </Field>
      <Field label="To">
        <select value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
          {definition.nodes
            .filter((n) => n.type !== 'start')
            .map((n) => (
              <option value={n.id} key={n.id}>
                {n.label}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Routing">
        <select
          value={form.routing.type}
          onChange={(e) =>
            setForm({
              ...form,
              routing:
                e.target.value === 'condition'
                  ? { type: 'condition', condition: newPredicate(definition.inputFields) }
                  : e.target.value === 'outcome'
                    ? { type: 'outcome', outcome: source.config.outcomes[0] || 'completed' }
                    : { type: e.target.value },
            })
          }
        >
          {choices.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      {form.routing.type === 'outcome' && (
        <Field label="Task outcome">
          <select
            value={form.routing.outcome}
            onChange={(e) =>
              setForm({ ...form, routing: { type: 'outcome', outcome: e.target.value } })
            }
          >
            {source.config.outcomes.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
      )}
      {form.routing.type === 'condition' && (
        <RuleEditor
          fields={definition.inputFields}
          value={form.routing.condition}
          onChange={(condition) => setForm({ ...form, routing: { type: 'condition', condition } })}
        />
      )}
      <p className="muted">
        Apply the complete connection before saving. Unfinished operands stay in this form.
      </p>
      <button>Apply connection</button>
      <button
        type="button"
        onClick={() => {
          setForm(structuredClone(item));
          useEditor.getState().setPending(false);
        }}
      >
        Cancel connection edits
      </button>
    </form>
  );
}
