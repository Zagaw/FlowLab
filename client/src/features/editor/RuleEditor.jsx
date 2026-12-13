import { operators } from '@flowlab/domain';
import { Field } from '../../components/common.jsx';
export function newPredicate(fields) {
  const f = fields[0];
  return f
    ? {
        kind: 'predicate',
        field: f.key,
        operator: 'eq',
        value:
          f.type === 'number'
            ? 0
            : f.type === 'boolean'
              ? false
              : f.type === 'enum'
                ? f.options[0]
                : '',
      }
    : null;
}
export function RuleEditor({ value, onChange, fields, depth = 1 }) {
  if (value.kind === 'group')
    return (
      <fieldset>
        <legend>Condition group · depth {depth}</legend>
        <select
          aria-label="Group operator"
          value={value.operator}
          onChange={(e) => onChange({ ...value, operator: e.target.value })}
        >
          <option value="all">ALL conditions</option>
          <option value="any">ANY condition</option>
        </select>
        {value.conditions.map((c, i) => (
          <div className="rule-child" key={i}>
            <RuleEditor
              value={c}
              fields={fields}
              depth={depth + 1}
              onChange={(c) =>
                onChange({
                  ...value,
                  conditions: value.conditions.map((v, j) => (j === i ? c : v)),
                })
              }
            />
            {value.conditions.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onChange({ ...value, conditions: value.conditions.filter((_, j) => i !== j) })
                }
              >
                Remove condition
              </button>
            )}
          </div>
        ))}
        {depth < 4 && (
          <button
            type="button"
            onClick={() =>
              onChange({ ...value, conditions: [...value.conditions, newPredicate(fields)] })
            }
          >
            Add condition
          </button>
        )}
        <button type="button" onClick={() => onChange(value.conditions[0])}>
          Ungroup
        </button>
      </fieldset>
    );
  const field = fields.find((f) => f.key === value.field);
  const existence = ['exists', 'notExists'].includes(value.operator);
  return (
    <fieldset>
      <legend>Typed condition</legend>
      <Field label="Input field">
        <select
          value={value.field}
          onChange={(e) => onChange(newPredicate([fields.find((f) => f.key === e.target.value)]))}
        >
          {fields.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Operator">
        <select
          value={value.operator}
          onChange={(e) => {
            const { value: _old, ...rest } = value;
            onChange({
              ...rest,
              operator: e.target.value,
              ...(['exists', 'notExists'].includes(e.target.value)
                ? {}
                : {
                    value:
                      field?.type === 'number'
                        ? 0
                        : field?.type === 'boolean'
                          ? false
                          : field?.type === 'enum'
                            ? field.options[0]
                            : '',
                  }),
            });
          }}
        >
          {(operators[field?.type] ?? []).map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </Field>
      {!existence && (
        <Field label="Operand">
          {field?.type === 'boolean' ? (
            <select
              value={String(value.value)}
              onChange={(e) => onChange({ ...value, value: e.target.value === 'true' })}
            >
              <option value="true">True</option>
              <option value="false">False</option>
            </select>
          ) : field?.type === 'enum' ? (
            <select
              value={value.value}
              onChange={(e) => onChange({ ...value, value: e.target.value })}
            >
              {field.options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ) : (
            <input
              type={field?.type === 'number' ? 'number' : 'text'}
              value={value.value ?? ''}
              onChange={(e) =>
                onChange({
                  ...value,
                  value:
                    field?.type === 'number' && e.target.value !== ''
                      ? Number(e.target.value)
                      : e.target.value,
                })
              }
            />
          )}
        </Field>
      )}
      <small>
        {field?.label} {value.operator} {!existence && String(value.value)}
      </small>
      {depth < 4 && (
        <button
          type="button"
          onClick={() => onChange({ kind: 'group', operator: 'all', conditions: [value] })}
        >
          Wrap in ALL/ANY group
        </button>
      )}
    </fieldset>
  );
}
