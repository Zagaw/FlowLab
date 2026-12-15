import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Workflow,
  Menu,
  X,
  GitBranch,
  Check,
  CheckCircle2,
  Layers3,
  Route,
  Play,
  FileCheck2,
  LockKeyhole,
  Wrench,
  ShoppingCart,
  Code2,
  Presentation,
  SearchCheck,
} from 'lucide-react';
import { templates } from '@flowlab/domain/fixtures';
import { purchaseExamples } from './example-data.js';
import styles from './Landing.module.css';

const features = [
  {
    icon: GitBranch,
    title: 'Make the rules visible.',
    text: 'Connect tasks, decisions, and outcomes on a visual canvas. Define typed inputs and business roles so the process has a clear meaning.',
    tag: 'Visual design',
  },
  {
    icon: SearchCheck,
    title: 'Find the path you missed.',
    text: 'Validate the structure, then test real examples. Diagnostic mode pinpoints missing routes and explains where a scenario stops.',
    tag: 'Validation & simulation',
  },
  {
    icon: Layers3,
    title: 'Keep the exact design.',
    text: 'Capture immutable revision snapshots. Return to a saved result even after the workflow or its scenarios change.',
    tag: 'Snapshots & history',
  },
  {
    icon: Route,
    title: 'Understand every decision.',
    text: 'Replay recorded steps, compare two runs, and check which nodes and connections a scenario suite actually exercised.',
    tag: 'Replay & comparison',
  },
];
const faqs = [
  [
    'Can I build a workflow from scratch?',
    'Yes. Start with a blank canvas and add start, task, decision, and end nodes. Configure inputs, roles, task outcomes, and structured routing conditions, then validate and save your design.',
  ],
  [
    'Does FlowLab perform live business actions?',
    'FlowLab models a process and simulates scenarios using the task outcomes you supply. Live approvals, emails, payments, staff scheduling, and third-party execution are outside its current scope.',
  ],
  [
    'What does configured processing time mean?',
    'It is the sum of configured task minutes for the visits recorded in a scenario, including attempted task visits. It excludes queues, calendars, and staff availability, so it is not a prediction of real turnaround time.',
  ],
  [
    'Can I revisit and share a result?',
    'Saved runs keep their snapshot and the scenario values used for execution. Replay them later, compare selected runs, export workflow JSON, or print a run report. Run reports include your sample input data.',
  ],
  [
    'Are my workflows private?',
    'Workflows and their snapshots, scenarios, and run history belong to your account. Business roles such as Manager are process labels, not additional account permissions. You control what you export and can archive, restore, or permanently delete a workflow.',
  ],
];
const diagramNodes = [
  {
    id: 'start',
    label: 'Request submitted',
    short: 'Request',
    type: 'start',
    x: 4,
    y: 40.7,
    w: 19,
  },
  {
    id: 'amount-check',
    label: 'Above manager limit?',
    short: 'Amount check',
    type: 'decision',
    x: 29,
    y: 40.7,
    w: 20,
  },
  {
    id: 'manager',
    label: 'Manager review',
    short: 'Manager review',
    type: 'task',
    x: 56,
    y: 11.6,
    w: 19,
  },
  {
    id: 'finance',
    label: 'Finance processing',
    short: 'Finance',
    type: 'task',
    x: 56,
    y: 70.2,
    w: 19,
  },
  { id: 'rejected', label: 'Rejected', short: 'Rejected', type: 'end', x: 82, y: 11.6, w: 18 },
  { id: 'approved', label: 'Approved', short: 'Approved', type: 'end', x: 82, y: 70.2, w: 18 },
];
const diagramEdges = [
  ['e-start-check', 'M161 179H203'],
  ['e-check-manager', 'M343 179H366V74H392'],
  ['e-check-finance', 'M343 195H366V285H392'],
  ['e-manager-finance', 'M459 109V258'],
  ['e-manager-rejected', 'M525 74H574'],
  ['e-finance-approved', 'M525 285H574'],
];

function Brand() {
  return (
    <Link to="/" className={styles.brand} aria-label="FlowLab home">
      <span>
        <Workflow size={24} aria-hidden="true" />
      </span>
      <strong>FlowLab</strong>
      <small>PROCESS STUDIO</small>
    </Link>
  );
}

export function TemplatePreview() {
  const [selected, setSelected] = useState('small');
  const example = purchaseExamples.find((e) => e.key === selected);
  const stopped = example.scenario.expectation.status === 'stopped';
  return (
    <figure
      className={styles.preview}
      id="example"
      aria-label="Interactive equipment purchase template example"
    >
      <figcaption className={styles.previewHeading}>
        <span>
          <Workflow size={17} aria-hidden="true" />
          <strong>Equipment purchase</strong>
        </span>
        <small>Illustrative template preview</small>
      </figcaption>
      <div className={styles.scenarioTabs} role="group" aria-label="Example scenario">
        {purchaseExamples.map((e) => (
          <button key={e.key} aria-pressed={selected === e.key} onClick={() => setSelected(e.key)}>
            {e.label}
          </button>
        ))}
      </div>
      <dl className={styles.exampleInputs}>
        <div>
          <dt>Request amount</dt>
          <dd>
            {example.scenario.inputs.amount.toLocaleString('en-US')} <span>MMK</span>
          </dd>
        </div>
        <div>
          <dt>Manager outcome</dt>
          <dd>{example.scenario.taskOutcomes.manager?.[0] ?? 'Not reached'}</dd>
        </div>
      </dl>
      <div className={styles.diagram} aria-hidden="true">
        <svg viewBox="0 0 700 360" preserveAspectRatio="none" className={styles.connectors}>
          <defs>
            <marker
              id="preview-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5L0 10z" fill="context-stroke" />
            </marker>
          </defs>
          {diagramEdges.map(([id, d]) => (
            <path
              key={id}
              d={d}
              className={`${styles.connector} ${example.edgeIds.includes(id) ? styles.activeConnector : ''} ${selected === 'missing' && id === 'e-manager-rejected' ? styles.missingConnector : ''}`}
              markerEnd="url(#preview-arrow)"
            />
          ))}
        </svg>
        {diagramNodes.map((n) => (
          <div
            key={n.id}
            style={{ left: `${n.x}%`, top: `${n.y}%`, width: `${n.w}%` }}
            className={`${styles.diagramNode} ${styles[n.type]} ${example.nodeIds.includes(n.id) ? styles.visitedNode : ''} ${stopped && n.id === 'manager' ? styles.stoppedNode : ''}`}
          >
            <small>
              {n.type === 'decision'
                ? 'DECISION'
                : n.type === 'task'
                  ? 'TASK'
                  : n.type.toUpperCase()}
            </small>
            <span>{n.short}</span>
            {example.nodeIds.includes(n.id) && <Check size={11} />}
          </div>
        ))}
        <span className={styles.threshold}>Above 500,000 MMK</span>
        <span className={styles.otherwise}>Otherwise</span>
      </div>
      <div className={styles.exampleResult} role="status" aria-live="polite">
        <div className={styles.resultTop}>
          <span className={stopped ? styles.stoppedResult : styles.completedResult}>
            {stopped ? <SearchCheck size={15} /> : <CheckCircle2 size={15} />}{' '}
            {stopped
              ? 'Stopped · missing route'
              : `Completed · ${example.scenario.expectation.businessOutcome}`}
          </span>
          <span>
            {example.processingMinutes} min <small>configured processing</small>
          </span>
        </div>
        <p>{example.explanation}</p>
        {stopped && <code>MISSING_OUTCOME_ROUTE</code>}
        <ol aria-label="Example path">
          {example.nodeIds.map((id) => (
            <li key={id}>{example.definition.nodes.find((n) => n.id === id).label}</li>
          ))}
        </ol>
      </div>
    </figure>
  );
}

export default function Landing({ user }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const destination = user ? '/workflows' : '/register';
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#landing-main">
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Brand />
          <button
            className={styles.menuButton}
            aria-expanded={menuOpen}
            aria-controls="landing-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}Menu
          </button>
          <nav
            id="landing-navigation"
            className={`${styles.navigation} ${menuOpen ? styles.navigationOpen : ''}`}
            aria-label="Main navigation"
          >
            {[
              ['#features', 'Features'],
              ['#how-it-works', 'How it works'],
              ['#templates', 'Templates'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMenuOpen(false)}>
                {label}
              </a>
            ))}
            <div className={styles.mobileActions}>
              {!user && <Link to="/login">Sign in</Link>}
              <Link to={destination}>{user ? 'Open workspace' : 'Create account'}</Link>
            </div>
          </nav>
          <div className={styles.headerActions}>
            {!user && (
              <Link className={styles.signIn} to="/login">
                Sign in
              </Link>
            )}
            <Link className={styles.primaryButton} to={destination}>
              {user ? 'Open workspace' : 'Get started'}
            </Link>
          </div>
        </div>
      </header>
      <main id="landing-main" className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>CLARITY BEFORE CODE</p>
              <h1>
                Design the process. <br />
                Test <em>every path.</em>
              </h1>
              <p className={styles.heroDescription}>
                Turn business rules into a workflow you can see, test, and explain. Find the missing
                paths before you build the real system.
              </p>
              <div className={styles.heroActions}>
                <Link className={styles.primaryButton} to={destination}>
                  {user ? 'Open your workspace' : 'Start designing'}
                </Link>
                <a className={styles.outlineButton} href="#example">
                  Explore the example
                </a>
              </div>
              <p className={styles.heroNote}>
                <LockKeyhole size={15} aria-hidden="true" />
                Private workflows. Explicit rules. Recorded results.
              </p>
            </div>
            <TemplatePreview />
          </div>
          <div className={styles.heroBottom}>
            <span>
              <GitBranch size={17} />
              Visual process design
            </span>
            <span>
              <Play size={17} />
              Deterministic scenarios
            </span>
            <span>
              <FileCheck2 size={17} />
              Traceable results
            </span>
          </div>
        </section>
        <section className={styles.introStrip}>
          <p>
            For the decisions that deserve <br />
            <strong>more than a diagram.</strong>
          </p>
          <div>
            <span>Analysts</span>
            <span>Developers</span>
            <span>Process owners</span>
            <span>Agencies & students</span>
          </div>
        </section>
        <section id="features" className={`${styles.section} ${styles.features}`}>
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>FROM ASSUMPTIONS TO EVIDENCE</p>
            <h2>
              A clear process. <br />A reason for every result.
            </h2>
            <p>
              A connected diagram is a starting point. FlowLab helps you check what the rules
              actually mean for the situations you care about.
            </p>
          </div>
          <div className={styles.featureGrid}>
            {features.map(({ icon: Icon, title, text, tag }) => (
              <article className={styles.feature} key={title}>
                <span className={styles.featureIcon}>
                  <Icon size={23} aria-hidden="true" />
                </span>
                <small>{tag}</small>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="how-it-works" className={styles.howSection}>
          <div className={styles.section}>
            <div className={styles.centerHeading}>
              <p className={styles.eyebrow}>A SIMPLE WAY TO FIND THE GAPS</p>
              <h2>Sketch it. Challenge it. Understand it.</h2>
              <p>Move from an idea to a process you can review with confidence.</p>
            </div>
            <ol className={styles.steps}>
              <li>
                <span>
                  <GitBranch size={25} />
                </span>
                <h3>Map your process</h3>
                <p>
                  Start with a blank canvas or a template. Add tasks, roles, inputs, and decision
                  rules. Save an exact revision as a snapshot.
                </p>
              </li>
              <li>
                <span>
                  <Play size={25} />
                </span>
                <h3>Challenge the rules</h3>
                <p>
                  Create scenarios with sample inputs and task outcomes. Try approvals, rejections,
                  boundaries, and revision loops.
                </p>
              </li>
              <li>
                <span>
                  <FileCheck2 size={25} />
                </span>
                <h3>Review the evidence</h3>
                <p>
                  Inspect the recorded path and explanations. Fix missing routes, rerun your
                  scenarios, and compare the results.
                </p>
              </li>
            </ol>
          </div>
        </section>
        <section id="templates" className={styles.section}>
          <div className={styles.splitHeading}>
            <div>
              <p className={styles.eyebrow}>START WITH SOMETHING CONCRETE</p>
              <h2>
                Real questions.
                <br />
                Ready-to-explore processes.
              </h2>
            </div>
            <p>
              Use the included templates and sample scenarios to understand a process, then make the
              design your own.
            </p>
          </div>
          <div className={styles.templateGrid}>
            {Object.entries(templates).map(([key, t]) => {
              const Icon = key === 'purchase' ? ShoppingCart : Wrench;
              return (
                <article key={key} className={styles.template}>
                  <div className={styles.templateTop}>
                    <span>
                      <Icon size={26} />
                    </span>
                    <small>INCLUDED TEMPLATE</small>
                  </div>
                  <h3>{t.definition.name}</h3>
                  <p>
                    {key === 'purchase'
                      ? 'What happens when a request crosses the approval threshold—or the manager rejects it? Explore both the standard route and the exception.'
                      : 'What happens after diagnosis, a declined quote, or a failed inspection? Keep the repair journey and its exceptional routes explicit.'}
                  </p>
                  <div className={styles.templateFacts}>
                    <span>{t.definition.nodes.length} nodes</span>
                    <span>{t.scenarios.length} sample scenarios</span>
                    <span>
                      {t.definition.roles.length} business{' '}
                      {t.definition.roles.length === 1 ? 'role' : 'roles'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
          <div className={styles.templateCta}>
            <p>Prefer to start from scratch? Your blank canvas is ready, too.</p>
            <Link className={styles.textLink} to={destination}>
              {user ? 'Open template library' : 'Create your workspace'}
            </Link>
          </div>
        </section>
        <section className={styles.useCases}>
          <div className={styles.section}>
            <div className={styles.sectionHeading}>
              <p className={styles.eyebrow}>BUILT FOR THE CONVERSATION BEFORE THE BUILD</p>
              <h2>
                Make the next review <br />a little clearer.
              </h2>
            </div>
            <div className={styles.audienceGrid}>
              {[
                [
                  Code2,
                  'For developers',
                  'Turn requirements into concrete scenarios before writing the operational application.',
                ],
                [
                  SearchCheck,
                  'For analysts',
                  'Make ownership, decisions, and exception paths visible enough to question.',
                ],
                [
                  Presentation,
                  'For agencies & students',
                  'Walk through proposed behavior and share a printable report or workflow definition.',
                ],
              ].map(([Icon, title, text]) => (
                <article key={title}>
                  <Icon size={25} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section id="faq" className={`${styles.section} ${styles.faqSection}`}>
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>A FEW USEFUL DETAILS</p>
            <h2>
              Before you <br />
              start designing.
            </h2>
            <p>Clear expectations are part of a good process.</p>
          </div>
          <div className={styles.faqList}>
            {faqs.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={styles.ctaSection}>
          <div>
            <span className={styles.ctaIcon}>
              <Workflow size={30} />
            </span>
            <p className={styles.eyebrow}>YOUR NEXT PROCESS STARTS HERE</p>
            <h2>Put your rules to the test.</h2>
            <p>Start with a template, explore a scenario, and see where the process takes you.</p>
            <Link className={styles.primaryButton} to={destination}>
              {user ? 'Open your workspace' : 'Create an account'}
            </Link>
            <small>Your workflows stay in your private account.</small>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <Brand />
        <p>Design the process. Test every path.</p>
        <nav aria-label="Footer navigation">
          <a href="#features">Features</a>
          <a href="#templates">Templates</a>
          <a href="#faq">Questions & privacy</a>
          {!user && <Link to="/login">Sign in</Link>}
        </nav>
      </footer>
    </div>
  );
}
