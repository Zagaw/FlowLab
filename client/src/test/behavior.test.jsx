import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useEditor } from '../stores/editor.js';
import { purchase } from '@flowlab/domain/fixtures';
import { Inspector } from '../features/editor/Inspector.jsx';
import { ScenarioForm } from '../features/scenarios/Scenarios.jsx';
import { graphNodes, graphEdges } from '../features/editor/Graph.jsx';
afterEach(cleanup);
describe('important editor behavior', () => {
  it('serializes domain graph without canvas state and keeps bounded undo/redo', () => {
    useEditor.getState().load({ definition: purchase, draftRevision: 7 });
    for (let i = 0; i < 55; i++)
      useEditor.getState().edit((d) => {
        d.name = `Edit ${i}`;
      });
    expect(useEditor.getState().past).toHaveLength(50);
    useEditor.getState().undo();
    expect(useEditor.getState().definition.name).toBe('Edit 53');
    useEditor.getState().redo();
    expect(useEditor.getState().definition.name).toBe('Edit 54');
    expect(graphNodes(purchase)[0].data.node.id).toBe('start');
    expect(graphEdges(purchase).find((e) => e.id === 'e-manager-rejected').sourceHandle).toBe(
      'outcome:rejected',
    );
    expect(purchase.nodes[0].data).toBeUndefined();
  });
  it('node deletion removes incident connections as one undoable edit', () => {
    useEditor.getState().load({ definition: purchase, draftRevision: 1 });
    const original = window.confirm;
    window.confirm = () => true;
    render(
      <Inspector
        definition={purchase}
        selection={{ kind: 'node', id: 'manager' }}
        onError={() => {}}
        onNotice={() => {}}
      />,
    );
    fireEvent.click(screen.getByText('Delete node'));
    expect(useEditor.getState().definition.nodes.some((n) => n.id === 'manager')).toBe(false);
    expect(
      useEditor
        .getState()
        .definition.edges.some((e) => e.source === 'manager' || e.target === 'manager'),
    ).toBe(false);
    useEditor.getState().undo();
    expect(useEditor.getState().definition).toEqual(purchase);
    window.confirm = original;
  });
  it('scenario controls preserve numeric types and ordered outcomes', () => {
    let saved;
    render(
      <ScenarioForm
        initial={{
          name: 'Example',
          description: '',
          inputs: { department: 'development', requestTitle: 'Laptop' },
          taskOutcomes: { manager: ['approved', 'rejected'] },
        }}
        definition={purchase}
        revision={1}
        onCancel={() => {}}
        onSubmit={(s) => {
          saved = s;
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText('Amount (MMK)'), { target: { value: '1200000' } });
    fireEvent.submit(screen.getByText('Save scenario').closest('form'));
    expect(saved.inputs.amount).toBe(1200000);
    expect(saved.taskOutcomes.manager).toEqual(['approved', 'rejected']);
  });
  it('removes only deleted outcome routes and atomically renames retained routes', () => {
    useEditor.getState().load({ definition: purchase, draftRevision: 1 });
    const confirm = window.confirm;
    window.confirm = () => true;
    try {
      render(
        <Inspector
          definition={purchase}
          selection={{ kind: 'node', id: 'manager' }}
          onError={() => {}}
          onNotice={() => {}}
        />,
      );
      fireEvent.change(screen.getByLabelText('Outcome 1'), { target: { value: 'accepted' } });
      fireEvent.click(screen.getByText('Apply node'));
      expect(
        useEditor.getState().definition.edges.find((e) => e.id === 'e-manager-finance').routing
          .outcome,
      ).toBe('accepted');
      expect(useEditor.getState().pendingEdits).toBe(false);
      cleanup();
      useEditor.getState().load({ definition: purchase, draftRevision: 1 });
      render(
        <Inspector
          definition={purchase}
          selection={{ kind: 'node', id: 'manager' }}
          onError={() => {}}
          onNotice={() => {}}
        />,
      );
      fireEvent.click(screen.getAllByText('Remove', { exact: true })[0]);
      fireEvent.click(screen.getByText('Apply node'));
      expect(useEditor.getState().definition.edges.some((e) => e.id === 'e-manager-finance')).toBe(
        false,
      );
      expect(
        useEditor.getState().definition.edges.find((e) => e.id === 'e-manager-rejected').routing
          .outcome,
      ).toBe('rejected');
    } finally {
      window.confirm = confirm;
    }
  });
  it('keeps unfinished condition operands local and supports explicit cancellation', () => {
    useEditor.getState().load({ definition: purchase, draftRevision: 1 });
    let error;
    render(
      <Inspector
        definition={purchase}
        selection={{ kind: 'edge', id: 'e-check-manager' }}
        onError={(e) => {
          error = e;
        }}
        onNotice={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText('Operand'), { target: { value: '' } });
    fireEvent.click(screen.getByText('Apply connection'));
    expect(error.code).toBe('INVALID_OPERAND');
    expect(useEditor.getState().definition.edges[1].routing.condition.value).toBe(500000);
    expect(useEditor.getState().pendingEdits).toBe(true);
    fireEvent.click(screen.getByText('Cancel connection edits'));
    expect(useEditor.getState().pendingEdits).toBe(false);
    expect(screen.getByLabelText('Operand')).toHaveValue(500000);
  });
});
