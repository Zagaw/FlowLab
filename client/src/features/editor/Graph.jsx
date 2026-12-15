import { useMemo, useEffect, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  useUpdateNodeInternals,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch, Square, Play, Flag } from 'lucide-react';
const icons = { start: Play, task: Square, decision: GitBranch, end: Flag };
const EMPTY_IDS = Object.freeze([]);
function ProcessNode({ data, selected }) {
  const n = data.node,
    Icon = icons[n.type];
  const updateNodeInternals = useUpdateNodeInternals();
  const outcomeHandles = n.type === 'task' ? JSON.stringify(n.config.outcomes) : null;
  useEffect(() => {
    if (outcomeHandles !== null) updateNodeInternals(n.id);
    // React Flow returns a fresh updater function; refresh only when handles change.
  }, [n.id, outcomeHandles]);
  const handles =
    n.type === 'task'
      ? n.config.outcomes.map((o) => ({ id: `outcome:${o}`, label: o }))
      : n.type === 'decision'
        ? [
            { id: 'condition', label: 'If' },
            { id: 'fallback', label: 'Otherwise' },
          ]
        : n.type === 'start'
          ? [{ id: 'always', label: '' }]
          : [];
  return (
    <div
      className={`process-node ${n.type} ${selected ? 'selected' : ''} ${data.current ? 'current' : ''} ${data.visited ? 'visited' : ''}`}
    >
      <div className="node-type">
        <Icon size={13} />
        {n.type}
        {data.current && <strong> • Current</strong>}
      </div>
      <strong>{n.label}</strong>
      {n.type === 'task' && (
        <small>
          {n.config.durationMinutes} min · {n.config.outcomes.length} outcomes
        </small>
      )}
      {n.type !== 'start' && <Handle type="target" position={Position.Top} />}
      <div className="node-ports">
        {handles.map((h, i) => (
          <span key={h.id}>
            {h.label}
            <Handle
              type="source"
              position={Position.Bottom}
              id={h.id}
              style={{ left: `${((i + 1) / (handles.length + 1)) * 100}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
const nodeTypes = { process: ProcessNode };
export function graphNodes(d, { selectedId, currentId, visited = EMPTY_IDS, measurements } = {}) {
  return d.nodes.map((n) => ({
    id: n.id,
    type: 'process',
    position: n.position,
    selected: n.id === selectedId,
    ...(measurements?.has(n.id) ? { measured: measurements.get(n.id) } : {}),
    data: { node: n, current: n.id === currentId, visited: visited.includes(n.id) },
  }));
}
export function graphEdges(d, { selectedId, visited = [] } = {}) {
  return d.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.routing.type === 'outcome' ? `outcome:${e.routing.outcome}` : e.routing.type,
    label:
      e.label ||
      (e.routing.type === 'fallback'
        ? 'Otherwise'
        : e.routing.type === 'outcome'
          ? e.routing.outcome
          : e.routing.type === 'condition'
            ? 'If condition'
            : ''),
    selected: e.id === selectedId,
    markerEnd: { type: MarkerType.ArrowClosed },
    style: {
      stroke: visited.includes(e.id) ? '#087d78' : '#8193a3',
      strokeWidth: visited.includes(e.id) ? 3 : 1.8,
    },
    labelStyle: { fontSize: 12 },
  }));
}
export function Graph({
  definition,
  selection,
  onSelect,
  onConnect,
  onMove,
  onDragStart,
  readOnly = false,
  currentId,
  visitedNodes = EMPTY_IDS,
  visitedEdges = EMPTY_IDS,
}) {
  const [instance, setInstance] = useState(null);
  // React Flow's dimensions belong to the canvas, never the persisted domain graph.
  const [measurements, setMeasurements] = useState(() => new Map());
  const nodeIds = useMemo(() => new Set(definition.nodes.map((n) => n.id)), [definition.nodes]);
  useEffect(() => {
    setMeasurements((current) =>
      [...current.keys()].every((id) => nodeIds.has(id))
        ? current
        : new Map([...current].filter(([id]) => nodeIds.has(id))),
    );
  }, [nodeIds]);
  const nodes = useMemo(
    () =>
      graphNodes(definition, {
        selectedId: selection?.kind === 'node' ? selection.id : null,
        currentId,
        visited: visitedNodes,
        measurements,
      }),
    [definition, selection, currentId, visitedNodes, measurements],
  );
  const edges = useMemo(
    () =>
      graphEdges(definition, {
        selectedId: selection?.kind === 'edge' ? selection.id : null,
        visited: visitedEdges,
      }),
    [definition, selection, visitedEdges],
  );
  useEffect(() => {
    const selectedEdge =
      selection?.kind === 'edge' ? definition.edges.find((e) => e.id === selection.id) : null;
    const id = currentId || (selection?.kind === 'node' ? selection.id : selectedEdge?.source);
    if (instance && id) {
      const n = definition.nodes.find((n) => n.id === id);
      const target = selectedEdge
        ? definition.nodes.find((n) => n.id === selectedEdge.target)
        : null;
      if (n)
        instance.setCenter(
          target ? (n.position.x + target.position.x) / 2 + 95 : n.position.x + 95,
          target ? (n.position.y + target.position.y) / 2 + 45 : n.position.y + 45,
          {
            zoom: 1,
            duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200,
          },
        );
    }
  }, [currentId, selection?.id, instance]);
  return (
    <div className="canvas" aria-label="Workflow canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onInit={setInstance}
        fitView
        minZoom={0.2}
        maxZoom={2}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        deleteKeyCode={null}
        onNodeClick={(_e, n) => onSelect?.({ kind: 'node', id: n.id })}
        onEdgeClick={(_e, e) => onSelect?.({ kind: 'edge', id: e.id })}
        onPaneClick={() => onSelect?.(null)}
        onConnect={onConnect}
        onNodeDragStart={onDragStart}
        onNodesChange={(changes) => {
          const entries = [...changes];
          setMeasurements((current) => {
            let next = current;
            for (const change of entries) {
              if (change.type !== 'dimensions' || !change.dimensions || !nodeIds.has(change.id))
                continue;
              const previous = next.get(change.id);
              if (
                previous?.width === change.dimensions.width &&
                previous?.height === change.dimensions.height
              )
                continue;
              if (next === current) next = new Map(current);
              next.set(change.id, { ...change.dimensions });
            }
            return next;
          });
          if (!readOnly) {
            const positions = entries.filter((c) => c.type === 'position' && c.position);
            if (positions.length) onMove?.(positions);
          }
        }}
      >
        <Background gap={24} size={1} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}
