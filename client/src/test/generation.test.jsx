import React from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GenerateWorkflow from '../features/generation/GenerateWorkflow.jsx';
import { purchase } from '@flowlab/domain/fixtures';
import { validateWorkflow } from '@flowlab/domain';

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../api/index.js', () => ({ api: (...args) => mocks.api(...args) }));
vi.mock('../features/editor/Graph.jsx', () => ({
  Graph: ({ definition }) => (
    <div aria-label="Workflow canvas">
      {definition.nodes.map((n) => (
        <span key={n.id}>{n.label}</span>
      ))}
    </div>
  ),
}));
let config, proposal;
const description =
  'An employee requests equipment; the manager approves or rejects requests above the threshold.';
function mount() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<GenerateWorkflow />} />
          <Route path="/workflows/:id/edit" element={<p>Editable workflow opened</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  config = {
    configured: true,
    model: 'google/gemma-4-31b-it:free',
    remaining: 10,
    resetAt: '2026-12-16T00:00:00Z',
  };
  proposal = {
    status: 'ready',
    questions: [],
    definition: purchase,
    summary: 'Equipment review',
    assumptions: ['Review all durations.'],
    validationReport: validateWorkflow(purchase),
  };
  mocks.api.mockReset().mockImplementation(async (path) => {
    if (path === '/workflow-generations/status') return config;
    if (path === '/workflow-generations') return proposal;
    if (path === '/workflows') return { _id: 'new-id', definition: purchase, draftRevision: 1 };
    throw new Error(path);
  });
});
afterEach(cleanup);
describe('AI generation review flow', () => {
  it('blocks provider calls after the local daily allowance is exhausted', async () => {
    config.remaining = 0;
    const user = userEvent.setup();
    mount();
    await screen.findByText(/The app’s daily allowance is used/);
    await user.type(screen.getByLabelText('Process description'), description);
    await user.click(screen.getByLabelText(/I understand that my description/));
    expect(screen.getByRole('button', { name: 'Generate workflow', exact: true })).toBeDisabled();
    expect(mocks.api.mock.calls.filter(([path]) => path === '/workflow-generations')).toHaveLength(
      0,
    );
  });
  it('requires disclosure consent and explicit rule review before creating an editable workflow', async () => {
    const user = userEvent.setup();
    mount();
    await user.type(screen.getByLabelText('Process description'), description);
    const generate = screen.getByRole('button', { name: 'Generate workflow', exact: true });
    expect(generate).toBeDisabled();
    await user.click(screen.getByLabelText(/I understand that my description/));
    await user.click(generate);
    const create = await screen.findByRole('button', { name: 'Create workflow and edit' });
    expect(create).toBeDisabled();
    expect(mocks.api.mock.calls.filter(([path]) => path === '/workflows')).toHaveLength(0);
    await user.click(screen.getByLabelText(/I reviewed the rules/));
    await user.click(create);
    await screen.findByText('Editable workflow opened');
    expect(mocks.api).toHaveBeenCalledWith('/workflows', {
      method: 'POST',
      body: { definition: purchase },
    });
  });
  it('supports Myanmar examples, selected language and clarification answers without saving a draft', async () => {
    proposal = {
      status: 'needs_clarification',
      summary: 'စည်းမျဉ်းကို ရှင်းပြပါ',
      questions: ['ခွင့်ရက် မည်မျှကျော်လျှင် စစ်ဆေးမည်နည်း။'],
      definition: null,
    };
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'မြန်မာ', exact: true }));
    expect(screen.getByLabelText('Process description').value).toContain('၃');
    await user.selectOptions(screen.getByLabelText('Generated labels and explanations'), 'my');
    await user.click(screen.getByLabelText(/I understand that my description/));
    await user.click(screen.getByRole('button', { name: 'Generate workflow', exact: true }));
    await user.type(await screen.findByLabelText(proposal.questions[0]), '၃ ရက်ထက်ကျော်လျှင်');
    await user.click(screen.getByRole('button', { name: 'Generate with answers' }));
    const body = mocks.api.mock.calls
      .filter(([path]) => path === '/workflow-generations')
      .at(-1)[1].body;
    expect(body.language).toBe('my');
    expect(body.answers[0].answer).toBe('၃ ရက်ထက်ကျော်လျှင်');
    expect(mocks.api.mock.calls.filter(([path]) => path === '/workflows')).toHaveLength(0);
  });
  it('preserves the description and allows a retry after provider rate limits', async () => {
    mocks.api.mockImplementation(async (path) => {
      if (path.endsWith('/status')) return config;
      throw Object.assign(new Error('Free provider busy'), {
        status: 429,
        code: 'AI_RATE_LIMITED',
      });
    });
    const user = userEvent.setup();
    mount();
    await user.type(screen.getByLabelText('Process description'), description);
    await user.click(screen.getByLabelText(/I understand that my description/));
    await user.click(screen.getByRole('button', { name: 'Generate workflow', exact: true }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI_RATE_LIMITED');
    expect(screen.getByLabelText('Process description')).toHaveValue(description);
    expect(screen.getByRole('button', { name: 'Generate workflow', exact: true })).toBeEnabled();
  });
  it('disables unavailable/exhausted generation and invalidates a preview when its description changes', async () => {
    const user = userEvent.setup();
    config.configured = false;
    mount();
    await screen.findByText(/Ask the administrator/);
    expect(screen.getByRole('button', { name: 'Generate workflow', exact: true })).toBeDisabled();
    cleanup();
    config.configured = true;
    mount();
    await user.type(screen.getByLabelText('Process description'), description);
    await user.click(screen.getByLabelText(/I understand that my description/));
    await user.click(screen.getByRole('button', { name: 'Generate workflow', exact: true }));
    await screen.findByRole('button', { name: 'Create workflow and edit' });
    await user.type(screen.getByLabelText('Process description'), ' Changed.');
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Create workflow and edit' }),
      ).not.toBeInTheDocument(),
    );
  });
});
