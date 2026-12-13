import { useState } from 'react';
import { useEditor } from '../../stores/editor.js';
import { Field } from '../../components/common.jsx';
const references = (c, key) =>
  c.kind === 'group' ? c.conditions.some((x) => references(x, key)) : c.field === key;
export function SchemaEditor({ onError }) {
  const d = useEditor((s) => s.definition),
    edit = useEditor((s) => s.edit);
  const [role, setRole] = useState('');
  const [field, setField] = useState(null);
  const [original, setOriginal] = useState(null);
  const safely = (fn) => {
    try {
      fn();
      onError(null);
    } catch (e) {
      onError(e);
    }
  };
  const saveField = (e) => {
    e.preventDefault();
    safely(() => {
      const value = { ...field };
      if (value.type === 'enum') value.options = value.optionsText.split(',').map((x) => x.trim());
      delete value.optionsText;
      if (
        original &&
        (original !== value.key ||
          d.inputFields.find((f) => f.key === original)?.type !== value.type) &&
        d.edges.some(
          (e) => e.routing.type === 'condition' && references(e.routing.condition, original),
        )
      )
        throw new Error(
          'This key/type is used by routing conditions. Remove or update those connections before changing it.',
        );
      edit((d) => {
        d.inputFields = original
          ? d.inputFields.map((f) => (f.key === original ? value : f))
          : [...d.inputFields, value];
      });
      setField(null);
      setOriginal(null);
      useEditor.getState().setPending(false);
    });
  };
  return (
    <div className="schema-editor" onChange={() => useEditor.getState().setPending(true)}>
      <h3>Business roles</h3>
      <p className="muted">Metadata for this process. These roles do not grant account access.</p>
      {d.roles.map((r) => (
        <div className="inline" key={r.id}>
          <span>
            {r.name} <small className="mono">{r.id}</small>
          </span>
          <button
            onClick={() => {
              const name = window.prompt('Role name', r.name);
              if (name)
                safely(() =>
                  edit((d) => {
                    d.roles = d.roles.map((x) => (x.id === r.id ? { ...x, name } : x));
                  }),
                );
            }}
          >
            Rename
          </button>
          <button
            onClick={() => {
              if (
                d.nodes.some((n) => n.type === 'task' && n.config.roleId === r.id) &&
                !window.confirm('Clear this role from its tasks and remove it?')
              )
                return;
              safely(() =>
                edit((d) => {
                  d.roles = d.roles.filter((x) => x.id !== r.id);
                  d.nodes = d.nodes.map((n) =>
                    n.type === 'task' && n.config.roleId === r.id
                      ? { ...n, config: { ...n.config, roleId: '' } }
                      : n,
                  );
                }),
              );
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          safely(() => {
            edit((d) => d.roles.push({ id: crypto.randomUUID(), name: role }));
            setRole('');
            useEditor.getState().setPending(false);
          });
        }}
      >
        <input
          aria-label="New role name"
          placeholder="e.g. Manager"
          maxLength={120}
          required
          value={role}
          onChange={(e) => setRole(e.target.value)}
        />
        <button>Add role</button>
      </form>
      <h3>Input fields</h3>
      {d.inputFields.map((f) => (
        <div className="inline" key={f.key}>
          <span>
            {f.label}{' '}
            <small>
              {f.type} · {f.required ? 'required' : 'optional'}
            </small>
          </span>
          <button
            onClick={() => {
              setOriginal(f.key);
              setField({
                ...structuredClone(f),
                ...(f.type === 'enum' ? { optionsText: f.options.join(', ') } : {}),
              });
            }}
          >
            Edit
          </button>
          <button
            onClick={() => {
              if (
                d.edges.some(
                  (e) => e.routing.type === 'condition' && references(e.routing.condition, f.key),
                ) &&
                !window.confirm(
                  'Delete this field and connections whose rules reference it? Existing scenarios need review.',
                )
              )
                return;
              safely(() =>
                edit((d) => {
                  d.inputFields = d.inputFields.filter((x) => x.key !== f.key);
                  d.edges = d.edges.filter(
                    (e) =>
                      e.routing.type !== 'condition' || !references(e.routing.condition, f.key),
                  );
                }),
              );
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        onClick={() => {
          setOriginal(null);
          setField({
            key: '',
            label: '',
            type: 'string',
            required: true,
            minLength: 0,
            maxLength: 120,
          });
        }}
      >
        Add input field
      </button>
      {field && (
        <form className="card" onSubmit={saveField}>
          <h4>{original ? 'Edit' : 'New'} field</h4>
          <Field
            label="Field key"
            value={field.key}
            pattern="[A-Za-z][A-Za-z0-9_]{0,63}"
            required
            onChange={(e) => setField({ ...field, key: e.target.value })}
          />
          <Field
            label="Field label"
            value={field.label}
            maxLength={120}
            required
            onChange={(e) => setField({ ...field, label: e.target.value })}
          />
          <Field label="Type">
            <select
              value={field.type}
              onChange={(e) =>
                setField({
                  key: field.key,
                  label: field.label,
                  required: field.required,
                  type: e.target.value,
                  ...(e.target.value === 'enum'
                    ? { optionsText: '' }
                    : e.target.value === 'string'
                      ? { minLength: 0, maxLength: 120 }
                      : e.target.value === 'number'
                        ? { integer: false }
                        : {}),
                })
              }
            >
              {['string', 'number', 'boolean', 'enum'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(e) => setField({ ...field, required: e.target.checked })}
            />
            Required
          </label>
          {field.type === 'number' && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={field.integer ?? false}
                  onChange={(e) => setField({ ...field, integer: e.target.checked })}
                />
                Integer
              </label>
              {['min', 'max'].map((k) => (
                <Field key={k} label={k}>
                  <input
                    type="number"
                    value={field[k] ?? ''}
                    onChange={(e) => {
                      const next = { ...field };
                      if (e.target.value === '') delete next[k];
                      else next[k] = Number(e.target.value);
                      setField(next);
                    }}
                  />
                </Field>
              ))}
            </>
          )}
          {field.type === 'string' &&
            ['minLength', 'maxLength'].map((k) => (
              <Field
                key={k}
                label={k}
                type="number"
                min="0"
                max="2000"
                value={field[k] ?? ''}
                onChange={(e) => setField({ ...field, [k]: Number(e.target.value) })}
              />
            ))}
          {field.type === 'enum' && (
            <Field
              label="Options, separated by commas"
              required
              value={field.optionsText}
              onChange={(e) => setField({ ...field, optionsText: e.target.value })}
            />
          )}
          <div className="actions">
            <button>Apply field</button>
            <button
              type="button"
              onClick={() => {
                setField(null);
                useEditor.getState().setPending(false);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
