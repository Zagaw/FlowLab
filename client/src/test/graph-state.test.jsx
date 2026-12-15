import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { purchase } from '@flowlab/domain/fixtures';
import { Graph } from '../features/editor/Graph.jsx';

const flow = vi.hoisted(() => ({ props: null }));
vi.mock('@xyflow/react', () => ({
  ReactFlow: (props) => {
    flow.props = props;
    return <div>{props.children}</div>;
  },
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  Handle: () => null,
  Position: { Top: 'top', Bottom: 'bottom' },
  MarkerType: { ArrowClosed: 'arrowclosed' },
  useUpdateNodeInternals: () => () => {},
}));
afterEach(cleanup);
const measurements = () =>
  new Set(
    purchase.nodes.map((n) => ({
      type: 'dimensions',
      id: n.id,
      dimensions: { width: 200, height: 90 },
    })),
  );

describe('canvas presentation state', () => {
  it('retains measured dimensions across controlled graph updates without changing domain data', () => {
    const onMove = vi.fn(),
      original = structuredClone(purchase);
    const { rerender } = render(<Graph definition={purchase} onMove={onMove} />);
    act(() => flow.props.onNodesChange(measurements()));
    const updated = structuredClone(purchase);
    updated.name = 'Saved process';
    rerender(<Graph definition={updated} onMove={onMove} />);
    expect(flow.props.nodes).toHaveLength(6);
    for (const node of flow.props.nodes) expect(node.measured).toEqual({ width: 200, height: 90 });
    expect(onMove).not.toHaveBeenCalled();
    expect(purchase).toEqual(original);
    for (const node of updated.nodes) expect(node).not.toHaveProperty('measured');
  });
  it('retains measurements during read-only replay and never forwards moves', () => {
    const onMove = vi.fn();
    const { rerender } = render(
      <Graph definition={purchase} readOnly currentId="start" onMove={onMove} />,
    );
    act(() => flow.props.onNodesChange(measurements()));
    rerender(<Graph definition={purchase} readOnly currentId="finance" onMove={onMove} />);
    expect(flow.props.nodes.find((n) => n.id === 'finance').data.current).toBe(true);
    for (const node of flow.props.nodes) expect(node.measured).toEqual({ width: 200, height: 90 });
    act(() =>
      flow.props.onNodesChange(
        new Set([{ type: 'position', id: 'start', position: { x: 1, y: 2 } }]),
      ),
    );
    expect(onMove).not.toHaveBeenCalled();
  });
});
