import { afterEach, describe, expect, it } from 'vitest';
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { simulate } from '@flowlab/domain';
import Landing from '../features/landing/Landing.jsx';
import { purchaseExamples } from '../features/landing/example-data.js';
afterEach(cleanup);
describe('public landing page', () => {
  it('uses reviewed example paths and times that agree with the domain engine', () => {
    for (const example of purchaseExamples) {
      const result = simulate({
        definition: example.definition,
        scenario: example.scenario,
        options: { mode: example.key === 'missing' ? 'diagnostic' : 'strict' },
      });
      expect(result.events.map((e) => e.nodeId)).toEqual(example.nodeIds);
      expect(result.events.map((e) => e.selectedEdgeId).filter(Boolean)).toEqual(example.edgeIds);
      expect(result.metrics.configuredProcessingMinutes).toBe(example.processingMinutes);
      expect(result.status).toBe(example.scenario.expectation.status);
    }
  });
  it('explains illustrative outcomes and links new visitors to registration', async () => {
    render(
      <MemoryRouter>
        <Landing />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Start designing' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('heading', { name: 'Equipment purchase', exact: true })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Repair shop', exact: true })).toBeVisible();
    const group = screen.getByRole('group', { name: 'Example scenario' }),
      user = userEvent.setup();
    await user.click(within(group).getByRole('button', { name: 'Rejected', exact: true }));
    expect(screen.getByRole('status')).toHaveTextContent('Completed · rejected');
    expect(screen.getByRole('status')).toHaveTextContent('30 min');
    await user.click(within(group).getByRole('button', { name: 'Missing route', exact: true }));
    expect(screen.getByRole('status')).toHaveTextContent('Stopped · missing route');
    expect(screen.getByRole('status')).toHaveTextContent('MISSING_OUTCOME_ROUTE');
  });
  it('offers signed-in visitors their existing workspace', () => {
    render(
      <MemoryRouter>
        <Landing user={{ name: 'Owner' }} />
      </MemoryRouter>,
    );
    for (const link of screen.getAllByRole('link', { name: 'Open workspace', exact: true }))
      expect(link).toHaveAttribute('href', '/workflows');
    expect(screen.queryByRole('link', { name: 'Sign in', exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open template library' })).toHaveAttribute(
      'href',
      '/workflows',
    );
  });
});
