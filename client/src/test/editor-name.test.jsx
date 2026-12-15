import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import Editor from '../features/editor/Editor.jsx';
import { useEditor } from '../stores/editor.js';
import { blankDefinition } from '@flowlab/domain/fixtures';

// Canvas measurement is unrelated to this text editing regression in JSDOM.
vi.mock('../features/editor/Graph.jsx', () => ({ Graph: () => <div>Workflow canvas</div> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openEditor() {
  let workflow = {
    _id: '507f1f77bcf86cd799439011',
    definition: blankDefinition(),
    draftRevision: 1,
    archivedAt: null,
  };
  const writes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      let data;
      if (url.endsWith('/auth/csrf')) data = { csrfToken: 'component-test-csrf' };
      else if (url.includes('/scenarios')) data = { items: [], nextCursor: null };
      else if (options.method === 'PUT') {
        const body = JSON.parse(options.body);
        writes.push(body);
        workflow = {
          ...workflow,
          definition: body.definition,
          draftRevision: workflow.draftRevision + 1,
        };
        data = workflow;
      } else if (options.method && options.method !== 'GET') {
        throw new Error('Invalid names must not reach a write endpoint.');
      } else data = workflow;
      return { ok: true, status: 200, json: async () => ({ data }) };
    }),
  );
  useEditor.getState().load(workflow);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [{ path: '/workflows/:workflowId/edit', element: <Editor /> }],
    { initialEntries: [`/workflows/${workflow._id}/edit`] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const input = await screen.findByLabelText('Workflow name');
  await waitFor(() => expect(input).toHaveValue('Untitled process'));
  return { input, writes, user: userEvent.setup() };
}

describe('workflow name editing', () => {
  it('deletes the final character, replaces the full name, and saves the replacement', async () => {
    const { input, writes, user } = await openEditor();
    await user.click(input);
    await user.keyboard('{End}' + '{Backspace}'.repeat('Untitled process'.length));
    expect(input).toHaveValue('');
    await user.type(input, 'U');
    await user.keyboard('{Backspace}');
    expect(input).toHaveValue('');
    expect(screen.queryByText(/CONTRACT_INVALID/)).not.toBeInTheDocument();
    await user.type(input, 'Purchase approvals');
    expect(screen.getByRole('heading', { name: 'Purchase approvals', exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].definition.name).toBe('Purchase approvals');
    expect(await screen.findByText('Saved revision 2')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(input).toHaveValue('Purchase approval');
    await user.click(screen.getByRole('button', { name: 'Redo', exact: true }));
    expect(input).toHaveValue('Purchase approvals');
  });

  it('keeps a cleared name editable and blocks save, validation and snapshot without requests', async () => {
    const { input, writes, user } = await openEditor();
    await user.clear(input);
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Unsaved', { exact: true })).toBeVisible();
    for (const name of ['Save', 'Validate', 'Create snapshot']) {
      await user.click(screen.getByRole('button', { name, exact: true }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Workflow name is required');
      expect(input).toHaveValue('');
    }
    expect(writes).toEqual([]);
    expect(useEditor.getState().revision).toBe(1);
    expect(useEditor.getState().definition.name).toBe('Untitled process');
  });
});
