import styles from './App.module.css';
import { createContext, useContext, useState, lazy, Suspense } from 'react';
import {
  createBrowserRouter,
  RouterProvider,
  Link,
  NavLink,
  Outlet,
  Navigate,
  useParams,
  useNavigate,
} from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Workflow as WorkflowIcon, LogOut, ArrowUpRight } from 'lucide-react';
import { api, clearCsrf } from '../api/index.js';
import { useApi, useAction, Loading, Message, Field, Empty } from '../components/common.jsx';
import Editor from '../features/editor/Editor.jsx';
import Scenarios from '../features/scenarios/Scenarios.jsx';
import { Runs, RunDetail, Versions, Compare } from '../features/simulations/Runs.jsx';
import Landing from '../features/landing/Landing.jsx';
const GenerateWorkflow = lazy(() => import('../features/generation/GenerateWorkflow.jsx'));
const Auth = createContext(null);
function Root() {
  const user = useApi('/auth/me');
  return (
    <Auth.Provider value={user}>
      <Outlet />
    </Auth.Provider>
  );
}
function LandingPage() {
  const auth = useContext(Auth);
  return <Landing user={auth.data} />;
}
function Protected() {
  const auth = useContext(Auth);
  if (auth.isPending) return <p className="standalone">Checking your session…</p>;
  if (auth.error?.status === 401) return <Navigate to="/login" replace />;
  if (auth.error) return <Message error={auth.error} />;
  return <Shell user={auth.data} />;
}
function Shell({ user }) {
  const nav = useNavigate(),
    cache = useQueryClient(),
    a = useAction();
  return (
    <div className={`app-shell ${styles.frame}`}>
      <header className="app-header">
        <Link className="brand" to="/workflows">
          <span className="brand-mark">
            <WorkflowIcon size={25} />
          </span>
          FlowLab<small>PROCESS STUDIO</small>
        </Link>
        <nav>
          <NavLink to="/workflows">My workflows</NavLink>
        </nav>
        <div className="account">
          <span>{user.name}</span>
          <button
            title="Log out"
            disabled={a.busy}
            onClick={() =>
              a.act(async () => {
                await api('/auth/logout', { method: 'POST', body: {} });
                clearCsrf();
                cache.clear();
                nav('/login');
              })
            }
          >
            <LogOut size={16} />
            Log out
          </button>
        </div>
      </header>
      <main>
        <Message {...a} />
        <Outlet />
      </main>
      <footer>FlowLab · Design the process. Test every path.</footer>
    </div>
  );
}
function AuthPage({ register = false }) {
  const a = useAction(),
    nav = useNavigate(),
    cache = useQueryClient();
  const [values, set] = useState({ name: '', email: '', password: '' });
  return (
    <div className="auth-layout">
      <section className="auth-intro">
        <Link className="brand" to="/">
          <WorkflowIcon /> FlowLab
        </Link>
        <p className="eyebrow">CLARITY BEFORE CODE</p>
        <h1>
          Every process
          <br />
          has a story.
          <br />
          <em>Test yours.</em>
        </h1>
        <p>
          Design business workflows, explore decisions, and find missing rules before they reach
          production.
        </p>
        <div className="auth-diagram">
          <span>Start</span>
          <i>→</i>
          <span>Decide</span>
          <i>→</i>
          <span>Understand</span>
        </div>
      </section>
      <section className="auth-form">
        <p className="eyebrow">YOUR PRIVATE WORKSPACE</p>
        <h2>{register ? 'Create your account' : 'Welcome back'}</h2>
        <p>
          {register
            ? 'Start designing with a blank canvas or a reviewed template.'
            : 'Sign in to your workflows and saved simulations.'}
        </p>
        <Message {...a} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            a.act(async () => {
              const body = register ? values : { email: values.email, password: values.password };
              const result = await api(`/auth/${register ? 'register' : 'login'}`, {
                method: 'POST',
                body,
              });
              cache.setQueryData(['/auth/me'], result.user);
              nav('/workflows');
            });
          }}
        >
          {register && (
            <Field
              label="Name"
              autoComplete="name"
              value={values.name}
              maxLength={80}
              required
              onChange={(e) => set({ ...values, name: e.target.value })}
            />
          )}
          <Field
            label="Email address"
            type="email"
            autoComplete="email"
            value={values.email}
            maxLength={254}
            required
            onChange={(e) => set({ ...values, email: e.target.value })}
          />
          <Field
            label="Password"
            type="password"
            autoComplete={register ? 'new-password' : 'current-password'}
            minLength={12}
            maxLength={128}
            required
            value={values.password}
            onChange={(e) => set({ ...values, password: e.target.value })}
          />
          <small>Use 12–128 characters.</small>
          <button className="primary wide" disabled={a.busy}>
            {a.busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
            <ArrowUpRight size={17} />
          </button>
        </form>
        <p>
          {register ? 'Already have an account?' : 'New to FlowLab?'}{' '}
          <Link to={register ? '/login' : '/register'}>
            {register ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </div>
  );
}
function Workflows() {
  const [archived, setArchived] = useState(false);
  const q = useApi(`/workflows?archived=${archived}`, { list: true }),
    templates = useApi('/templates');
  const a = useAction(),
    nav = useNavigate(),
    cache = useQueryClient();
  const refresh = () =>
    cache.invalidateQueries({ predicate: (q) => q.queryKey[0]?.startsWith('/workflows?') });
  const permanentlyDelete = (workflow) => {
    if (
      !window.confirm(
        `Delete “${workflow.definition.name}” permanently?\n\nThis will delete the workflow, all snapshots, scenarios, and run history. This cannot be undone.`,
      )
    )
      return;
    a.act(async () => {
      try {
        await api(`/workflows/${workflow._id}`, {
          method: 'DELETE',
          body: { expectedRevision: workflow.draftRevision },
        });
        cache.removeQueries({
          predicate: (q) => q.queryKey[0]?.startsWith(`/workflows/${workflow._id}`),
        });
        a.setNotice(
          `“${workflow.definition.name}” and all its snapshots, scenarios, and run history were permanently deleted.`,
        );
      } finally {
        await refresh();
      }
    });
  };
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">YOUR PROCESS WORKSPACE</p>
          <h1>Workflows</h1>
          <p>Make the rules visible. Explore what happens next.</p>
        </div>
        <div className="actions">
          <Link className="button" to="/workflows/generate">
            Generate from description
          </Link>
          <label className="button">
            Import JSON
            <input
              className="file-input"
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files[0];
                if (file)
                  a.act(async () => {
                    if (file.size > 1024 * 1024) throw new Error('Import limit is 1 MiB.');
                    const w = await api('/workflows/import', {
                      method: 'POST',
                      body: JSON.parse(await file.text()),
                    });
                    refresh();
                    nav(`/workflows/${w._id}/edit`);
                  });
                e.target.value = '';
              }}
            />
          </label>
          <button
            className="primary"
            disabled={a.busy}
            onClick={() =>
              a.act(async () => {
                const w = await api('/workflows', { method: 'POST', body: {} });
                refresh();
                nav(`/workflows/${w._id}/edit`);
              })
            }
          >
            + Blank workflow
          </button>
        </div>
      </div>
      <Message {...a} />
      <section className="template-strip">
        <div>
          <p className="eyebrow">A HEAD START</p>
          <h2>Start with a template</h2>
          <p>Reviewed processes with sample scenarios.</p>
        </div>
        {templates.data?.map((t) => (
          <button
            className="template-card"
            key={t.key}
            disabled={a.busy}
            onClick={() =>
              a.act(async () => {
                const w = await api(`/templates/${t.key}/instantiate`, {
                  method: 'POST',
                  body: {},
                });
                refresh();
                nav(`/workflows/${w._id}/edit`);
              })
            }
          >
            <WorkflowIcon size={23} />
            <strong>{t.name}</strong>
            <span>{t.description}</span>
            <ArrowUpRight size={17} />
          </button>
        ))}
      </section>
      <div className="list-heading">
        <h2>{archived ? 'Archived' : 'Your'} workflows</h2>
        <div className="tabs">
          <button aria-pressed={!archived} onClick={() => setArchived(false)}>
            Active
          </button>
          <button aria-pressed={archived} onClick={() => setArchived(true)}>
            Archived
          </button>
        </div>
      </div>
      <Loading query={q}>
        {(items) =>
          items.length ? (
            <div className="cards">
              {items.map((w) => (
                <article className="workflow-card card" key={w._id}>
                  <div className="workflow-icon">
                    <WorkflowIcon />
                  </div>
                  <small>REVISION {w.draftRevision}</small>
                  <h3>
                    {w.deletingAt ? (
                      w.definition.name
                    ) : (
                      <Link to={`/workflows/${w._id}/edit`}>{w.definition.name}</Link>
                    )}
                  </h3>
                  <p>{w.definition.description || 'An open canvas for your next process.'}</p>
                  {w.deletingAt && (
                    <p className="error">
                      Deletion is incomplete. Retry deletion to finish removing this workflow and
                      its history.
                    </p>
                  )}
                  <small>Updated {new Date(w.updatedAt).toLocaleString()}</small>
                  <div className="actions">
                    {w.deletingAt ? (
                      <button disabled>Deletion pending</button>
                    ) : (
                      <Link className="button" to={`/workflows/${w._id}/edit`}>
                        Open workflow
                      </Link>
                    )}
                    <button
                      disabled={a.busy || !!w.deletingAt}
                      onClick={() =>
                        a.act(async () => {
                          const copy = await api(`/workflows/${w._id}/duplicate`, {
                            method: 'POST',
                            body: {},
                          });
                          refresh();
                          nav(`/workflows/${copy._id}/edit`);
                        })
                      }
                    >
                      Duplicate
                    </button>
                    <button
                      disabled={a.busy || !!w.deletingAt}
                      onClick={() =>
                        a.act(async () => {
                          await api(`/workflows/${w._id}/archive`, {
                            method: 'PATCH',
                            body: { archived: !archived, expectedRevision: w.draftRevision },
                          });
                          refresh();
                        })
                      }
                    >
                      {archived ? 'Restore' : 'Archive'}
                    </button>
                    <button
                      className="danger"
                      disabled={a.busy}
                      onClick={() => permanentlyDelete(w)}
                    >
                      {w.deletingAt ? 'Retry deletion' : 'Delete permanently'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty>
              <WorkflowIcon size={36} />
              <h3>{archived ? 'No archived workflows' : 'Your first process starts here'}</h3>
              <p>Create a blank workflow or use a template above.</p>
            </Empty>
          )
        }
      </Loading>
    </>
  );
}
function WorkflowShell() {
  const { workflowId } = useParams();
  return (
    <>
      <nav className="workflow-nav" aria-label="Workflow sections">
        {[
          ['edit', 'Design'],
          ['scenarios', 'Scenarios'],
          ['versions', 'Snapshots'],
          ['runs', 'Run history'],
        ].map(([route, label]) => (
          <NavLink key={route} to={`/workflows/${workflowId}/${route}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
const router = createBrowserRouter([
  {
    element: <Root />,
    errorElement: (
      <div className="standalone">
        <h1>Unable to open this page</h1>
        <p>Reload the application or return to your workflows.</p>
        <a href="/workflows">Open workflows</a>
      </div>
    ),
    children: [
      { path: '/', element: <LandingPage /> },
      { path: '/login', element: <AuthPage /> },
      { path: '/register', element: <AuthPage register /> },
      {
        element: <Protected />,
        children: [
          { path: '/workflows', element: <Workflows /> },
          {
            path: '/workflows/generate',
            element: (
              <Suspense fallback={<p role="status">Opening workflow generation…</p>}>
                <GenerateWorkflow />
              </Suspense>
            ),
          },
          {
            path: '/workflows/:workflowId',
            element: <WorkflowShell />,
            children: [
              { index: true, element: <Navigate to="edit" replace /> },
              { path: 'edit', element: <Editor /> },
              { path: 'scenarios', element: <Scenarios /> },
              { path: 'versions', element: <Versions /> },
              { path: 'runs', element: <Runs /> },
              { path: 'runs/:runId', element: <RunDetail /> },
              { path: 'compare', element: <Compare /> },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/workflows" replace /> },
    ],
  },
]);
export default function App() {
  return <RouterProvider router={router} />;
}
