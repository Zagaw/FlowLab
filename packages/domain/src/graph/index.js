/** Build adjacency once per graph. Arrays retain IDs; branch choice never uses array order. */
export function indexGraph(d) {
  const nodes = new Map(d.nodes.map((n) => [n.id, n]));
  const outgoing = new Map(d.nodes.map((n) => [n.id, []]));
  const incoming = new Map(d.nodes.map((n) => [n.id, []]));
  for (const e of d.edges) {
    outgoing.get(e.source).push(e);
    incoming.get(e.target).push(e);
  }
  return { nodes, outgoing, incoming };
}
export function reachable(seeds, adjacent, reverse = false) {
  const seen = new Set();
  const pending = [...seeds];
  while (pending.length) {
    const id = pending.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of adjacent.get(id) ?? []) pending.push(reverse ? e.source : e.target);
  }
  return seen;
}
