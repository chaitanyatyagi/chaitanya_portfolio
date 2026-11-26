// ---------------------------------------------------------------------------
// The Data Modeling answer document and every edit the studio can make to it.
// Pure functions (doc in → new doc out), so undo/redo is a stack of documents
// and the grader (shared/grader/model.js) reads exactly what the canvas shows.
//
//   { entities: [{ id, name, kind, x, y,
//                  columns: [{ id, name, type, pk, nn, uq, data, ref: { entity, column }, note }],
//                  uniques: [[colId…]], indexes: [{ id, name, cols: [colId…] }],
//                  partition: [colId…], sort: colId, gsis: [{ id, name, partition, sort }] }],
//     notes: [{ id, x, y, text }] }
// ---------------------------------------------------------------------------
import { useCallback, useRef, useState } from 'react';

export const CARD_W = 300;
export const HEAD_H = 46;
export const ROW_H = 34;

let counter = 0;
export const uid = (p) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function parseDoc(text) {
  try {
    const d = JSON.parse(text || '{}');
    return { entities: Array.isArray(d.entities) ? d.entities : [], notes: Array.isArray(d.notes) ? d.notes : [] };
  } catch {
    return { entities: [], notes: [] };
  }
}

const mapEntity = (doc, id, fn) => ({ ...doc, entities: doc.entities.map((e) => (e.id === id ? fn(e) : e)) });
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'column';

export const KIND_DEFAULT = { schema: 'table', warehouse: 'dim', nosql: 'table' };

export function addEntity(doc, { kind, x, y, name }) {
  const n = doc.entities.length + 1;
  const base = name || (kind === 'fact' ? `fact_${n}` : kind === 'dim' || kind === 'scd2' ? `dim_${n}` : kind === 'collection' ? `collection_${n}` : `table_${n}`);
  const entity = { id: uid('e'), name: base, kind, x: Math.round(x), y: Math.round(y), columns: [] };
  return { doc: { ...doc, entities: [...doc.entities, entity] }, id: entity.id };
}

export const updateEntity = (doc, id, patch) => mapEntity(doc, id, (e) => ({ ...e, ...patch }));

export function removeEntity(doc, id) {
  return {
    ...doc,
    entities: doc.entities.filter((e) => e.id !== id).map((e) => ({
      ...e,
      columns: e.columns.map((c) => (c.ref?.entity === id ? { ...c, ref: undefined } : c)),
    })),
  };
}

export function duplicateEntity(doc, id) {
  const src = doc.entities.find((e) => e.id === id);
  if (!src) return { doc, id: null };
  const idMap = {};
  const columns = src.columns.map((c) => { const nid = uid('c'); idMap[c.id] = nid; return { ...c, id: nid, pk: c.pk, ref: c.ref }; });
  const remap = (ids) => (ids || []).map((x) => idMap[x]).filter(Boolean);
  const copy = {
    ...src, id: uid('e'), name: `${src.name}_copy`, x: src.x + 40, y: src.y + 40, columns,
    uniques: (src.uniques || []).map(remap), indexes: (src.indexes || []).map((ix) => ({ ...ix, id: uid('i'), cols: remap(ix.cols) })),
    partition: remap(src.partition), sort: idMap[src.sort], gsis: (src.gsis || []).map((g) => ({ ...g, id: uid('g'), partition: remap(g.partition), sort: idMap[g.sort] })),
  };
  return { doc: { ...doc, entities: [...doc.entities, copy] }, id: copy.id };
}

export function addColumn(doc, entityId, init = {}) {
  const col = { id: uid('c'), name: init.name || 'column', type: init.type || 'text', ...init };
  if (init.name) col.name = uniqueName(doc.entities.find((e) => e.id === entityId), slug(init.name));
  return { doc: mapEntity(doc, entityId, (e) => ({ ...e, columns: [...e.columns, col] })), id: col.id };
}

function uniqueName(entity, name) {
  const names = new Set((entity?.columns || []).map((c) => c.name));
  if (!names.has(name)) return name;
  for (let i = 2; ; i++) if (!names.has(`${name}_${i}`)) return `${name}_${i}`;
}

export const updateColumn = (doc, entityId, colId, patch) => mapEntity(doc, entityId, (e) => ({
  ...e, columns: e.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
}));

export function removeColumn(doc, entityId, colId) {
  const strip = (ids) => (ids || []).filter((x) => x !== colId);
  return {
    ...doc,
    entities: doc.entities.map((e) => {
      const columns = e.columns
        .filter((c) => !(e.id === entityId && c.id === colId))
        .map((c) => (c.ref?.entity === entityId && c.ref?.column === colId ? { ...c, ref: undefined } : c));
      if (e.id !== entityId) return { ...e, columns };
      return {
        ...e, columns,
        uniques: (e.uniques || []).map(strip).filter((u) => u.length),
        indexes: (e.indexes || []).map((ix) => ({ ...ix, cols: strip(ix.cols) })).filter((ix) => ix.cols.length),
        partition: strip(e.partition), sort: e.sort === colId ? undefined : e.sort,
        gsis: (e.gsis || []).map((g) => ({ ...g, partition: strip(g.partition), sort: g.sort === colId ? undefined : g.sort })),
      };
    }),
  };
}

export function moveColumn(doc, entityId, colId, dir) {
  return mapEntity(doc, entityId, (e) => {
    const i = e.columns.findIndex((c) => c.id === colId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= e.columns.length) return e;
    const columns = [...e.columns];
    [columns[i], columns[j]] = [columns[j], columns[i]];
    return { ...e, columns };
  });
}

// Drag one table onto another: the child gets foreign-key columns copying the
// parent's primary key (or links an existing column when dropped on one).
export function linkTables(doc, childId, parentId) {
  const parent = doc.entities.find((e) => e.id === parentId);
  const pk = (parent?.columns || []).filter((c) => c.pk);
  if (!pk.length) return { doc, error: `Give ${parent?.name || 'that table'} a primary key first — a foreign key copies it.` };
  let next = doc;
  for (const k of pk) {
    const name = pk.length === 1 && /^(id|key)$/i.test(k.name) ? `${parent.name.replace(/^(dim_|fact_)/, '').replace(/s$/, '')}_${k.name}` : k.name;
    next = addColumn(next, childId, { name, type: k.type, nn: true, ref: { entity: parentId, column: k.id } }).doc;
  }
  return { doc: next };
}

export const setRef = (doc, entityId, colId, ref) => updateColumn(doc, entityId, colId, { ref, ...(ref ? { data: undefined } : {}) });

export function addNote(doc, x, y) {
  const note = { id: uid('n'), x: Math.round(x), y: Math.round(y), text: '' };
  return { doc: { ...doc, notes: [...(doc.notes || []), note] }, id: note.id };
}
export const updateNote = (doc, id, patch) => ({ ...doc, notes: doc.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
export const removeNote = (doc, id) => ({ ...doc, notes: doc.notes.filter((n) => n.id !== id) });

export function autoLayout(doc) {
  // Facts in the middle row for warehouse models; otherwise a tidy grid.
  const order = [...doc.entities].sort((a, b) => (a.kind === 'fact' ? -1 : 0) - (b.kind === 'fact' ? -1 : 0));
  const cols = Math.max(2, Math.ceil(Math.sqrt(order.length)));
  const heights = [];
  const placed = order.map((e, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const y = 60 + (heights[r - 1] || 0);
    heights[r] = Math.max(heights[r] || 0, (heights[r - 1] || 0) + HEAD_H + e.columns.length * ROW_H + 120);
    return { ...e, x: 60 + c * (CARD_W + 120), y };
  });
  return { ...doc, entities: placed };
}

export const entityHeight = (e) => HEAD_H + Math.max(1, e.columns.length) * ROW_H + ROW_H;

// ---- SQL view ----------------------------------------------------------------------
const ident = (n) => (/^[a-z_][a-z0-9_]*$/.test(n) ? n : `"${String(n).replace(/"/g, '""')}"`);

export function toSQL(doc, format) {
  const byId = Object.fromEntries(doc.entities.map((e) => [e.id, e]));
  if (format === 'nosql') {
    return doc.entities.map((e) => {
      const name = (ids) => (ids || []).map((id) => e.columns.find((c) => c.id === id)?.name).filter(Boolean).join(', ') || '—';
      const lines = [`${e.kind === 'collection' ? 'COLLECTION' : 'TABLE'} ${e.name}`, `  partition key: ${name(e.partition)}`, `  sort key:      ${name(e.sort ? [e.sort] : [])}`];
      for (const g of e.gsis || []) lines.push(`  index ${g.name}: partition (${name(g.partition)})${g.sort ? ` sort (${name([g.sort])})` : ''}`);
      lines.push(`  attributes:    ${e.columns.map((c) => c.name).join(', ') || '—'}`);
      return lines.join('\n');
    }).join('\n\n');
  }
  const out = [];
  for (const e of doc.entities) {
    const lines = e.columns.map((c) => `  ${ident(c.name)} ${c.type || 'text'}${c.nn || c.pk ? ' NOT NULL' : ''}${c.uq ? ' UNIQUE' : ''}`);
    const pk = e.columns.filter((c) => c.pk).map((c) => ident(c.name));
    if (pk.length) lines.push(`  PRIMARY KEY (${pk.join(', ')})`);
    for (const u of e.uniques || []) {
      const cols = u.map((id) => e.columns.find((c) => c.id === id)?.name).filter(Boolean);
      if (cols.length) lines.push(`  UNIQUE (${cols.map(ident).join(', ')})`);
    }
    const groups = {};
    for (const c of e.columns.filter((x) => x.ref && byId[x.ref.entity])) (groups[c.ref.entity] ||= []).push(c);
    for (const [pid, cs] of Object.entries(groups)) {
      const p = byId[pid];
      const targets = cs.map((c) => p.columns.find((x) => x.id === c.ref.column)?.name || '?');
      lines.push(`  FOREIGN KEY (${cs.map((c) => ident(c.name)).join(', ')}) REFERENCES ${ident(p.name)} (${targets.map(ident).join(', ')})`);
    }
    const kind = e.kind && e.kind !== 'table' ? ` -- ${e.kind === 'scd2' ? 'dimension (SCD2)' : e.kind === 'dim' ? 'dimension' : e.kind}` : '';
    out.push(`CREATE TABLE ${ident(e.name)} (${kind}\n${lines.join(',\n')}\n);`);
    for (const ix of e.indexes || []) {
      const cols = ix.cols.map((id) => e.columns.find((c) => c.id === id)?.name).filter(Boolean);
      if (cols.length) out.push(`CREATE INDEX ${ident(ix.name || `${e.name}_idx`)} ON ${ident(e.name)} (${cols.map(ident).join(', ')});`);
    }
  }
  return out.join('\n\n');
}

// ---- undo / redo -------------------------------------------------------------------
// `change(next, key)`: edits sharing a key within 700 ms (typing a name) merge
// into one undo step.
export function useHistory(initial) {
  const [state, setState] = useState({ past: [], present: initial, future: [] });
  const last = useRef({ key: null, at: 0 });
  const change = useCallback((next, key = null) => {
    setState((s) => {
      if (next === s.present) return s;
      const now = Date.now();
      const merge = key && last.current.key === key && now - last.current.at < 700;
      last.current = { key, at: now };
      const past = merge ? s.past : [...s.past.slice(-99), s.present];
      return { past, present: next, future: [] };
    });
  }, []);
  const undo = useCallback(() => setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s)), []);
  const reset = useCallback((doc) => setState({ past: [], present: doc, future: [] }), []);
  return { doc: state.present, change, undo, redo, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
