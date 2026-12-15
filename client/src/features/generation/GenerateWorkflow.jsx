import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles, CheckCircle2, Languages, GitBranch } from 'lucide-react';
import { parseDefinition, validateWorkflow } from '@flowlab/domain';
import { api } from '../../api/index.js';
import { Field, Message, useApi } from '../../components/common.jsx';
import { Graph } from '../editor/Graph.jsx';
import styles from './Generation.module.css';

const examples = {
  en: 'An employee submits a leave request with a number of days. If leave is more than 3 days, a manager approves or rejects it. Approved requests and requests of 3 days or fewer go to HR processing, then end as approved. Rejected requests end as rejected. Manager review takes 10 minutes; HR processing takes 5 minutes.',
  my: 'ဝန်ထမ်းသည် ခွင့်ရက်အရေအတွက်ဖြင့် ခွင့်လျှောက်သည်။ ခွင့်ရက် ၃ ရက်ထက်ကျော်လျှင် မန်နေဂျာက ခွင့်ပြုခြင်း သို့မဟုတ် ငြင်းပယ်ခြင်း ပြုလုပ်သည်။ ခွင့်ပြုထားသော လျှောက်လွှာများနှင့် ၃ ရက် သို့မဟုတ် ထိုထက်နည်းသော လျှောက်လွှာများကို HR က ဆောင်ရွက်ပြီး ခွင့်ပြုသည်။ ငြင်းပယ်ထားသော လျှောက်လွှာများကို ငြင်းပယ်ခြင်းဖြင့် အဆုံးသတ်သည်။ မန်နေဂျာစစ်ဆေးချိန် ၁၀ မိနစ်နှင့် HR ဆောင်ရွက်ချိန် ၅ မိနစ် ဖြစ်သည်။',
};
function describeCondition(c, fields) {
  if (c.kind === 'group')
    return `(${c.conditions.map((i) => describeCondition(i, fields)).join(c.operator === 'all' ? ' AND ' : ' OR ')})`;
  const operators = { eq: '=', neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤' };
  return `${fields.find((f) => f.key === c.field)?.label ?? c.field} ${operators[c.operator] ?? c.operator} ${Object.hasOwn(c, 'value') ? JSON.stringify(c.value) : ''}`;
}
export function ProposalPreview({ proposal }) {
  const d = proposal.definition;
  return (
    <section className={styles.preview} aria-label="Generated workflow preview">
      <div className={styles.previewHeader}>
        <div>
          <p className="eyebrow">PROPOSED DESIGN</p>
          <h2>{d.name}</h2>
          <p>{proposal.summary}</p>
        </div>
        <span className={styles.valid}>
          <CheckCircle2 size={17} /> Structure validated
        </span>
      </div>
      <div className={styles.facts}>
        <span>{d.nodes.length} nodes</span>
        <span>{d.edges.length} connections</span>
        <span>{d.inputFields.length} inputs</span>
        <span>{d.roles.length} roles</span>
      </div>
      <div className={styles.canvas}>
        <Graph key={JSON.stringify(d)} definition={d} readOnly />
      </div>
      <div className={styles.reviewDetails}>
        <h3>Review the business rules</h3>
        <p>
          Structural validation checks the graph. Confirm that the rules below match your process.
        </p>
        <ul>
          {d.edges.map((e) => (
            <li key={e.id}>
              <strong>{d.nodes.find((n) => n.id === e.source).label}</strong> →{' '}
              {d.nodes.find((n) => n.id === e.target).label}
              <br />
              <small>
                {e.routing.type === 'condition'
                  ? describeCondition(e.routing.condition, d.inputFields)
                  : e.routing.type === 'outcome'
                    ? `Outcome: ${e.routing.outcome}`
                    : e.routing.type === 'fallback'
                      ? 'Otherwise'
                      : 'Always'}
              </small>
            </li>
          ))}
        </ul>
        <details>
          <summary>Inputs, roles and task configuration</summary>
          <h4>Inputs</h4>
          <ul>
            {d.inputFields.map((f) => (
              <li key={f.key}>
                {f.label} · {f.type} · {f.required ? 'Required' : 'Optional'}
                {f.type === 'enum' ? ` · ${f.options.join(', ')}` : ''}
              </li>
            ))}
          </ul>
          <h4>Roles</h4>
          <ul>
            {d.roles.map((r) => (
              <li key={r.id}>{r.name}</li>
            ))}
          </ul>
          <h4>Tasks</h4>
          <ul>
            {d.nodes
              .filter((n) => n.type === 'task')
              .map((n) => (
                <li key={n.id}>
                  {n.label} · {d.roles.find((r) => r.id === n.config.roleId)?.name} ·{' '}
                  {n.config.durationMinutes} min · {n.config.outcomes.join(', ')}
                </li>
              ))}
          </ul>
        </details>
        <h3>Assumptions to check</h3>
        {proposal.assumptions.length ? (
          <ul>
            {proposal.assumptions.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        ) : (
          <p>No assumptions were listed. Review the rules before accepting.</p>
        )}
        {proposal.validationReport.issues.length > 0 && (
          <details>
            <summary>Validation warnings ({proposal.validationReport.warningCount})</summary>
            <ul>
              {proposal.validationReport.issues.map((i, j) => (
                <li key={j}>
                  {i.code}: {i.message}
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className={styles.caveat}>
          Task minutes are configured processing time. They exclude queues and staff availability.
          Generated designs are proposals for simulation; tasks do not perform live business
          actions.
        </p>
      </div>
    </section>
  );
}

export default function GenerateWorkflow() {
  const status = useApi('/workflow-generations/status');
  const navigate = useNavigate(),
    cache = useQueryClient();
  const [description, setDescription] = useState(''),
    [language, setLanguage] = useState('auto');
  const [consent, setConsent] = useState(false),
    [reviewed, setReviewed] = useState(false);
  const [answers, setAnswers] = useState([]),
    [responses, setResponses] = useState([]);
  const [proposal, setProposal] = useState(null),
    [error, setError] = useState(null);
  const [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false);
  const request = useRef(null),
    intent = useRef(null),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    const before = (e) => {
      if (busy || saving) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [busy, saving]);
  const clearProposal = () => {
    setProposal(null);
    setReviewed(false);
    setError(null);
    setAnswers([]);
    setResponses([]);
    intent.current = null;
  };
  const generate = async (e) => {
    e.preventDefault();
    const nextAnswers = [
      ...answers,
      ...(proposal?.status === 'needs_clarification'
        ? proposal.questions.map((question, i) => ({
            question,
            answer: responses[i]?.trim() ?? '',
          }))
        : []),
    ];
    const body = { description, language, consent, answers: nextAnswers },
      fingerprint = JSON.stringify(body);
    if (!intent.current || intent.current.fingerprint !== fingerprint)
      intent.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError(null);
    setReviewed(false);
    request.current = new AbortController();
    try {
      const result = await api('/workflow-generations', {
        method: 'POST',
        body,
        key: intent.current.key,
        signal: request.current.signal,
      });
      if (!mounted.current) return;
      if (result.status === 'ready') {
        result.definition = parseDefinition(result.definition);
        result.validationReport = validateWorkflow(result.definition);
        if (!result.validationReport.canRunStrict)
          throw new Error(
            'The proposal has unresolved validation errors. Refine your description.',
          );
      }
      setAnswers(nextAnswers);
      setResponses([]);
      setProposal(result);
      intent.current = null;
    } catch (e) {
      if (mounted.current && e.name !== 'AbortError') {
        setError(e);
        if (e.status) intent.current = null;
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
        status.refetch();
      }
    }
  };
  const accept = async () => {
    if (!reviewed || proposal?.status !== 'ready' || saving) return;
    setSaving(true);
    setError(null);
    try {
      const w = await api('/workflows', {
        method: 'POST',
        body: { definition: proposal.definition },
      });
      await cache.invalidateQueries({ predicate: (q) => q.queryKey[0]?.startsWith('/workflows?') });
      cache.setQueryData([`/workflows/${w._id}`], w);
      navigate(`/workflows/${w._id}/edit`);
    } catch (e) {
      setError(e);
    } finally {
      if (mounted.current) setSaving(false);
    }
  };
  const exhausted = status.data?.remaining === 0;
  const disabled =
    busy || saving || status.isPending || !!status.error || !status.data?.configured || exhausted;
  return (
    <div className={styles.page}>
      <Link to="/workflows">Back to workflows</Link>
      <div className={styles.heading}>
        <div>
          <p className="eyebrow">DESCRIBE THE PROCESS</p>
          <h1>From an idea to a workflow.</h1>
          <p>
            Write in English, Myanmar, or both. Review the proposal, then make it your own on the
            canvas.
          </p>
        </div>
        <Sparkles size={38} aria-hidden="true" />
      </div>
      <div className={styles.layout}>
        <section className={styles.formPanel} aria-label="Workflow generation form">
          <h2>
            <Languages size={21} /> Describe your workflow
          </h2>
          <p>
            Include who does each task, the decision rules, and what happens after approval or
            rejection.
          </p>
          <div className={styles.examples}>
            <span>Try a description:</span>
            {[
              ['en', 'English'],
              ['my', 'မြန်မာ'],
            ].map(([key, label]) => (
              <button
                key={key}
                disabled={busy || saving}
                onClick={() => {
                  clearProposal();
                  setDescription(examples[key]);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <form onSubmit={generate}>
            <fieldset disabled={busy || saving} className={styles.fieldset}>
              <Field label="Process description">
                <textarea
                  value={description}
                  onChange={(e) => {
                    clearProposal();
                    setDescription(e.target.value);
                  }}
                  minLength={20}
                  maxLength={6000}
                  required
                  rows={10}
                  dir="auto"
                  placeholder="Describe your process… / သင့်လုပ်ငန်းစဉ်ကို ဖော်ပြပါ…"
                />
              </Field>
              <small>
                {description.length.toLocaleString()} / 6,000 characters · Myanmar Unicode supported
              </small>
              <Field label="Generated labels and explanations">
                <select
                  value={language}
                  onChange={(e) => {
                    setLanguage(e.target.value);
                    setProposal(null);
                    setReviewed(false);
                    intent.current = null;
                  }}
                >
                  <option value="auto">Match description</option>
                  <option value="en">English</option>
                  <option value="my">မြန်မာ (Myanmar · experimental)</option>
                </select>
              </Field>
              {(language === 'my' ||
                (language === 'auto' && /[\u1000-\u109f]/.test(description))) && (
                <small>
                  Myanmar output is experimental with free models. Check the wording and routing
                  carefully; provider timeouts can occur.
                </small>
              )}
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  required
                />
                <span>
                  I understand that my description and clarification answers will be sent to
                  OpenRouter and the selected model provider. Their data policies apply.
                </span>
              </label>
              {proposal?.status === 'needs_clarification' && (
                <section className={styles.clarifications} aria-label="Clarification questions">
                  <h3>A few details to clarify</h3>
                  <p dir="auto">{proposal.summary}</p>
                  {proposal.questions.map((question, i) => (
                    <Field key={question} label={question}>
                      <textarea
                        dir="auto"
                        rows={2}
                        required
                        maxLength={1000}
                        value={responses[i] ?? ''}
                        onChange={(e) =>
                          setResponses((s) => {
                            const next = [...s];
                            next[i] = e.target.value;
                            return next;
                          })
                        }
                      />
                    </Field>
                  ))}
                </section>
              )}
              <Message error={error} />
              <button
                className="primary"
                disabled={
                  disabled || !consent || answers.length + (proposal?.questions?.length ?? 0) > 12
                }
              >
                <Sparkles size={17} />
                {busy
                  ? 'Generating proposal…'
                  : proposal?.status === 'needs_clarification'
                    ? 'Generate with answers'
                    : 'Generate workflow'}
              </button>
              {answers.length + (proposal?.questions?.length ?? 0) > 12 && (
                <p role="alert">
                  The clarification limit is reached. Update your description with the answers to
                  start again.
                </p>
              )}
            </fieldset>
          </form>
          <p className={styles.caveat}>
            Free providers may retain submitted text and use it to improve their services. Use
            sample process descriptions without confidential or personal data.
          </p>
          {busy && (
            <p role="status" aria-live="polite" className={styles.progress}>
              Building and checking your proposal. Free requests can take several minutes, including
              one correction.
            </p>
          )}
          {status.isPending && <p role="status">Checking AI availability…</p>}
          <Message error={status.error} />
          {status.data && (
            <div className={styles.availability}>
              {!status.data.configured ? (
                <p role="status">
                  AI generation is unavailable. Ask the administrator to configure the AI provider.
                  Your existing workflows remain available.
                </p>
              ) : (
                <>
                  <strong>Free model · {status.data.model}</strong>
                  <p>
                    {status.data.remaining} provider attempts available within this app’s daily
                    allowance. Clarifications and corrections use attempts; OpenRouter may have
                    additional limits.
                  </p>
                  <small>Allowance resets {new Date(status.data.resetAt).toLocaleString()}.</small>
                  {exhausted && (
                    <p role="status">
                      The app’s daily allowance is used. Your description stays here so you can
                      retry after the reset.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </section>
        <div className={styles.resultColumn}>
          {proposal?.status === 'ready' ? (
            <>
              <ProposalPreview proposal={proposal} />
              <section className={styles.acceptPanel}>
                <label className={styles.checkbox}>
                  <input
                    type="checkbox"
                    checked={reviewed}
                    disabled={busy || saving}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  <span>
                    I reviewed the rules and assumptions and want to create this workflow.
                  </span>
                </label>
                <button className="primary" disabled={!reviewed || busy || saving} onClick={accept}>
                  {saving ? 'Creating workflow…' : 'Create workflow and edit'}
                </button>
                <p>
                  This creates a new private workflow. You can edit it, save revisions, create
                  snapshots, and simulate it as usual.
                </p>
              </section>
            </>
          ) : proposal?.status === 'unsupported' ? (
            <section className={styles.empty} role="status">
              <GitBranch size={36} />
              <h2>This process needs another capability</h2>
              <p dir="auto">{proposal.summary}</p>
              <p>
                Refine the description to use tasks, decisions, outcomes and sequential routes, or
                design the supported parts manually.
              </p>
            </section>
          ) : (
            <section className={styles.empty}>
              <GitBranch size={40} />
              <h2>Your proposed workflow appears here.</h2>
              <p>
                FlowLab will arrange the nodes, check the connections, and show the assumptions for
                your review.
              </p>
              <ol>
                <li>Describe the process</li>
                <li>Review the design</li>
                <li>Continue on the editable canvas</li>
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
