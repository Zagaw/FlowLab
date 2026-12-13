import { create } from 'zustand';
import { parseDefinition } from '@flowlab/domain';
/** Meaningful edits only; transient canvas state is never serialized. */
export const useEditor = create((set, get) => ({
  definition: null,
  revision: null,
  dirty: false,
  pendingEdits: false,
  past: [],
  future: [],
  selection: null,
  saveState: 'Saved',
  load: (w) =>
    set({
      definition: structuredClone(w.definition),
      revision: w.draftRevision,
      dirty: false,
      pendingEdits: false,
      past: [],
      future: [],
      selection: null,
      saveState: `Saved revision ${w.draftRevision}`,
    }),
  setPending: (pendingEdits) => set({ pendingEdits }),
  select: (selection) => {
    if (
      get().pendingEdits &&
      !window.confirm('Discard unfinished inspector/schema edits and change selection?')
    )
      return;
    set({ selection, pendingEdits: false });
  },
  edit: (fn) => {
    const { definition, past } = get();
    const next = structuredClone(definition);
    fn(next);
    parseDefinition(next);
    set({
      definition: next,
      past: [...past, definition].slice(-50),
      future: [],
      dirty: true,
      saveState: 'Unsaved',
    });
  },
  beginDrag: () => set((s) => ({ past: [...s.past, s.definition].slice(-50), future: [] })),
  move: (changes) => {
    const current = get().definition;
    if (
      !changes.some((c) => {
        const n = current.nodes.find((n) => n.id === c.id);
        return n && c.position && (n.position.x !== c.position.x || n.position.y !== c.position.y);
      })
    )
      return;
    set((s) => ({
      definition: {
        ...s.definition,
        nodes: s.definition.nodes.map((n) => {
          const change = changes.find((c) => c.id === n.id && c.position);
          return change ? { ...n, position: change.position } : n;
        }),
      },
      dirty: true,
      saveState: 'Unsaved',
    }));
  },
  undo: () => {
    const s = get();
    if (s.past.length)
      set({
        definition: s.past.at(-1),
        past: s.past.slice(0, -1),
        future: [s.definition, ...s.future].slice(0, 50),
        dirty: true,
        saveState: 'Unsaved',
      });
  },
  redo: () => {
    const s = get();
    if (s.future.length)
      set({
        definition: s.future[0],
        future: s.future.slice(1),
        past: [...s.past, s.definition].slice(-50),
        dirty: true,
        saveState: 'Unsaved',
      });
  },
  acknowledge: (w) =>
    set({
      revision: w.draftRevision,
      dirty: false,
      saveState: `Saved revision ${w.draftRevision}`,
    }),
  status: (saveState) => set({ saveState }),
}));
