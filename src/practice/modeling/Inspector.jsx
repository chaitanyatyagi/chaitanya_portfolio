// ---------------------------------------------------------------------------
// Right-hand inspector of the modeling studio: edits whatever is selected on
// the canvas — a table (name, kind, columns, composite UNIQUEs, ordered
// indexes, NoSQL keys and secondary indexes), a column (name, type, flags,
// which data point it stores, what it references), a relationship or a note.
// With nothing selected it shows an overview of the model and the shortcuts.
// ---------------------------------------------------------------------------
import { useMemo, useState } from 'react';
import {
  updateEntity, removeEntity, duplicateEntity, addColumn, updateColumn, removeColumn,
  moveColumn, setRef, removeNote, uid,
} from './doc.js';

const TYPES = ['bigint', 'int', 'smallint', 'numeric(12,2)', 'text', 'varchar(255)', 'char(2)', 'boolean', 'date', 'timestamptz', 'uuid', 'jsonb', 'string', 'number', 'map', 'list', 'set'];
export const SYSTEM_PURPOSE = { '#sk': 'Surrogate key', '#from': 'Valid from', '#to': 'Valid to', '#current': 'Is current flag', '#loaded': 'Load timestamp' };
const KINDS = {
  schema: [['table', 'Table']],
  warehouse: [['fact', 'Fact'], ['dim', 'Dimension'], ['scd2', 'Dimension · SCD type 2']],
  nosql: [['table', 'Table'], ['collection', 'Collection']],
};

function Field({ label, hint, children }) {
  return (
    <div className="mdi-field" role="group" aria-label={label}>
      <span className="mdi-label">{label}</span>
      {children}
      {hint && <span className="mdi-hint">{hint}</span>}
    </div>
  );
}

function Toggle({ on, onChange, children, title }) {
  return <button type="button" className={`mdi-toggle${on ? ' is-on' : ''}`} aria-pressed={on} title={title} onClick={() => onChange(!on)}>{children}</button>;
}

// Ordered multi-column picker: click columns to append; × removes.
function ColumnSequence({ entity, value, onChange, placeholder = 'Add a column…' }) {
  const name = (id) => entity.columns.find((c) => c.id === id)?.name || '?';
  const rest = entity.columns.filter((c) => !value.includes(c.id));
  return (
    <div className="mdi-seq">
      {value.map((id, i) => (
        <span key={id} className="mdi-seq-item"><i>{i + 1}</i>{name(id)}<button type="button" aria-label={`Remove ${name(id)}`} onClick={() => onChange(value.filter((x) => x !== id))}>×</button></span>
      ))}
      {rest.length > 0 && (
        <select value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
          <option value="">{placeholder}</option>
          {rest.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
    </div>
  );
}

// Searchable data-point picker grouped by the brief's groups.
function DataPicker({ spec, value, onChange, used, format }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const out = {};
    for (const d of spec.data || []) {
      if (q && !`${d.label} ${d.id} ${d.group}`.toLowerCase().includes(q.toLowerCase())) continue;
      (out[d.group] ||= []).push(d);
    }
    return out;
  }, [spec.data, q]);
  const system = format === 'nosql' ? [] : Object.entries(SYSTEM_PURPOSE).filter(([id, label]) => !q || label.toLowerCase().includes(q.toLowerCase()) || id.includes(q));
  return (
    <div className="mdi-picker">
      <input type="search" placeholder="Search data points…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mdi-picker-list">
        <button type="button" className={!value ? 'is-on' : ''} onClick={() => onChange(undefined)}>— nothing (your own column)</button>
        {Object.entries(groups).map(([g, items]) => (
          <div key={g} className="mdi-picker-group">
            <span>{g}</span>
            {items.map((d) => (
              <button key={d.id} type="button" className={value === d.id ? 'is-on' : ''} onClick={() => onChange(d.id)}>
                {d.label}
                {d.measure && <em>measure</em>}{d.history && <em>history</em>}
                {used[d.id] > 0 && value !== d.id && <small>stored ×{used[d.id]}</small>}
              </button>
            ))}
          </div>
        ))}
        {system.length > 0 && (
          <div className="mdi-picker-group">
            <span>Technical columns</span>
            {system.map(([id, label]) => <button key={id} type="button" className={value === id ? 'is-on' : ''} onClick={() => onChange(id)}>{label}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}

function EntityPanel({ doc, entity: e, format, spec, change, select }) {
  const kinds = KINDS[format] || KINDS.schema;
  const set = (patch, key) => change(updateEntity(doc, e.id, patch), key);
  return (
    <>
      <div className="mdi-head">
        <span className="mdi-eyebrow">{kinds.find(([k]) => k === e.kind)?.[1] || 'Table'}</span>
        <div className="mdi-actions">
          <button type="button" onClick={() => { const r = duplicateEntity(doc, e.id); change(r.doc); select({ type: 'entity', id: r.id }); }}>Duplicate</button>
          <button type="button" className="is-danger" onClick={() => { change(removeEntity(doc, e.id)); select(null); }}>Delete</button>
        </div>
      </div>
      <Field label="Name"><input value={e.name} onChange={(ev) => set({ name: ev.target.value }, `name:${e.id}`)} spellCheck={false} /></Field>
      {kinds.length > 1 && (
        <Field label="Kind" hint={format === 'warehouse' ? 'A fact’s primary key is its grain. SCD2 dimensions keep a row per version.' : undefined}>
          <div className="mdi-seg">{kinds.map(([k, l]) => <button key={k} type="button" className={e.kind === k ? 'is-on' : ''} onClick={() => set({ kind: k })}>{l}</button>)}</div>
        </Field>
      )}

      <div className="mdi-section">
        <div className="mdi-section-head"><b>Columns</b><span>{e.columns.length}</span></div>
        <ul className="mdi-cols">
          {e.columns.map((c, i) => (
            <li key={c.id}>
              <button type="button" className="mdi-col-open" onClick={() => select({ type: 'column', entity: e.id, id: c.id })}>
                <span className="mdi-col-name">{c.name}</span>
                <span className="mdi-col-meta">{c.type}{c.pk ? ' · PK' : ''}{c.ref ? ' · FK' : ''}{c.data ? ` · ${(spec.data || []).find((d) => d.id === c.data)?.label || SYSTEM_PURPOSE[c.data] || c.data}` : ''}</span>
              </button>
              <span className="mdi-col-tools">
                <button type="button" disabled={i === 0} title="Move up" onClick={() => change(moveColumn(doc, e.id, c.id, -1))}>↑</button>
                <button type="button" disabled={i === e.columns.length - 1} title="Move down" onClick={() => change(moveColumn(doc, e.id, c.id, 1))}>↓</button>
                <button type="button" title="Delete column" onClick={() => change(removeColumn(doc, e.id, c.id))}>×</button>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="mdi-add" onClick={() => { const r = addColumn(doc, e.id, { name: 'new_column' }); change(r.doc); select({ type: 'column', entity: e.id, id: r.id }); }}>+ Add column</button>
      </div>

      {format !== 'nosql' && (
        <>
          <div className="mdi-section">
            <div className="mdi-section-head"><b>Composite UNIQUE</b><span>{(e.uniques || []).length}</span></div>
            <p className="mdi-note">Single-column uniqueness is a flag on the column. Use this for “no two rows share these values together”.</p>
            {(e.uniques || []).map((u, i) => (
              <div key={i} className="mdi-row">
                <ColumnSequence entity={e} value={u} onChange={(next) => set({ uniques: (e.uniques || []).map((x, j) => (j === i ? next : x)).filter((x) => x.length) })} />
                <button type="button" className="mdi-x" title="Remove constraint" onClick={() => set({ uniques: e.uniques.filter((_, j) => j !== i) })}>×</button>
              </div>
            ))}
            <AddFromColumns entity={e} label="+ Add UNIQUE (…)" onAdd={(cols) => set({ uniques: [...(e.uniques || []), cols] })} />
          </div>
          <div className="mdi-section">
            <div className="mdi-section-head"><b>Indexes</b><span>{(e.indexes || []).length}</span></div>
            <p className="mdi-note">Column order matters: an index serves filters on its leading columns, then a sort on the next one.</p>
            {(e.indexes || []).map((ix, i) => (
              <div key={ix.id} className="mdi-block">
                <div className="mdi-row">
                  <input className="mdi-small" value={ix.name} onChange={(ev) => set({ indexes: e.indexes.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) }, `ix:${ix.id}`)} spellCheck={false} />
                  <button type="button" className="mdi-x" title="Drop index" onClick={() => set({ indexes: e.indexes.filter((_, j) => j !== i) })}>×</button>
                </div>
                <ColumnSequence entity={e} value={ix.cols} onChange={(cols) => set({ indexes: e.indexes.map((x, j) => (j === i ? { ...x, cols } : x)).filter((x) => x.cols.length) })} />
              </div>
            ))}
            <AddFromColumns entity={e} label="+ Add index" onAdd={(cols) => set({ indexes: [...(e.indexes || []), { id: uid('i'), name: `${e.name}_idx${(e.indexes || []).length + 1}`, cols }] })} />
          </div>
        </>
      )}

      {format === 'nosql' && (
        <>
          <div className="mdi-section">
            <div className="mdi-section-head"><b>Primary key</b></div>
            <Field label="Partition key" hint="Columns hashed together to pick the partition. Choose for even spread.">
              <ColumnSequence entity={e} value={e.partition || []} onChange={(partition) => set({ partition })} />
            </Field>
            <Field label="Sort key" hint="Orders items inside a partition; range conditions apply here.">
              <select value={e.sort || ''} onChange={(ev) => set({ sort: ev.target.value || undefined })}>
                <option value="">— none</option>
                {e.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="mdi-section">
            <div className="mdi-section-head"><b>Secondary indexes</b><span>{(e.gsis || []).length}</span></div>
            {(e.gsis || []).map((g, i) => {
              const put = (patch, key) => set({ gsis: e.gsis.map((x, j) => (j === i ? { ...x, ...patch } : x)) }, key);
              return (
                <div key={g.id || i} className="mdi-block">
                  <div className="mdi-row">
                    <input className="mdi-small" value={g.name} onChange={(ev) => put({ name: ev.target.value }, `gsi:${i}`)} spellCheck={false} />
                    <button type="button" className="mdi-x" title="Remove index" onClick={() => set({ gsis: e.gsis.filter((_, j) => j !== i) })}>×</button>
                  </div>
                  <Field label="Partition"><ColumnSequence entity={e} value={g.partition || []} onChange={(partition) => put({ partition })} /></Field>
                  <Field label="Sort">
                    <select value={g.sort || ''} onChange={(ev) => put({ sort: ev.target.value || undefined })}>
                      <option value="">— none</option>
                      {e.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                </div>
              );
            })}
            <button type="button" className="mdi-add" onClick={() => set({ gsis: [...(e.gsis || []), { id: uid('g'), name: `${e.name}_by_${(e.gsis || []).length + 1}`, partition: [] }] })}>+ Add secondary index</button>
          </div>
        </>
      )}
    </>
  );
}

function AddFromColumns({ entity, label, onAdd }) {
  if (!entity.columns.length) return null;
  return (
    <select className="mdi-add-select" value="" onChange={(ev) => ev.target.value && onAdd([ev.target.value])}>
      <option value="">{label}</option>
      {entity.columns.map((c) => <option key={c.id} value={c.id}>starting with {c.name}</option>)}
    </select>
  );
}

function ColumnPanel({ doc, entity: e, column: c, format, spec, change, select, used }) {
  const set = (patch, key) => change(updateColumn(doc, e.id, c.id, patch), key);
  const targets = doc.entities.filter((x) => x.columns.length);
  const refEntity = c.ref && doc.entities.find((x) => x.id === c.ref.entity);
  return (
    <>
      <div className="mdi-head">
        <button type="button" className="mdi-back" onClick={() => select({ type: 'entity', id: e.id })}>‹ {e.name}</button>
        <div className="mdi-actions">
          <button type="button" className="is-danger" onClick={() => { change(removeColumn(doc, e.id, c.id)); select({ type: 'entity', id: e.id }); }}>Delete</button>
        </div>
      </div>
      <div className="mdi-pair">
        <Field label="Column name"><input value={c.name} onChange={(ev) => set({ name: ev.target.value }, `cname:${c.id}`)} spellCheck={false} /></Field>
        <Field label="Type">
          <input list="mdi-types" value={c.type || ''} onChange={(ev) => set({ type: ev.target.value }, `ctype:${c.id}`)} spellCheck={false} />
          <datalist id="mdi-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
      </div>
      {format !== 'nosql' && (
        <Field label="Constraints">
          <div className="mdi-toggles">
            <Toggle on={Boolean(c.pk)} onChange={(v) => set({ pk: v || undefined, ...(v ? { nn: true } : {}) })} title="Part of the primary key">Primary key</Toggle>
            <Toggle on={Boolean(c.nn || c.pk)} onChange={(v) => !c.pk && set({ nn: v || undefined })} title="NOT NULL">Not null</Toggle>
            <Toggle on={Boolean(c.uq)} onChange={(v) => set({ uq: v || undefined })} title="UNIQUE on this column alone">Unique</Toggle>
          </div>
        </Field>
      )}
      {format === 'nosql' && (
        <Field label="Key role">
          <div className="mdi-toggles">
            <Toggle on={(e.partition || []).includes(c.id)} onChange={(v) => change(updateEntity(doc, e.id, { partition: v ? [...(e.partition || []), c.id] : (e.partition || []).filter((x) => x !== c.id) }))}>Partition key</Toggle>
            <Toggle on={e.sort === c.id} onChange={(v) => change(updateEntity(doc, e.id, { sort: v ? c.id : undefined }))}>Sort key</Toggle>
          </div>
        </Field>
      )}

      {format !== 'nosql' && (
        <div className="mdi-section">
          <div className="mdi-section-head"><b>References</b></div>
          <p className="mdi-note">A foreign key stores the referenced column’s data point — so it doesn’t link one itself. Tip: drag the column’s dot onto the target column.</p>
          <div className="mdi-stack">
            <select value={c.ref?.entity || ''} onChange={(ev) => {
              const t = doc.entities.find((x) => x.id === ev.target.value);
              const col = t && (t.columns.find((x) => x.pk) || t.columns[0]);
              change(setRef(doc, e.id, c.id, col ? { entity: t.id, column: col.id } : undefined));
            }}>
              <option value="">— no reference</option>
              {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {refEntity && (
              <select value={c.ref.column} onChange={(ev) => change(setRef(doc, e.id, c.id, { entity: refEntity.id, column: ev.target.value }))}>
                {refEntity.columns.map((x) => <option key={x.id} value={x.id}>{x.name}{x.pk ? ' (PK)' : ''}</option>)}
              </select>
            )}
          </div>
        </div>
      )}

      {!c.ref && (
        <div className="mdi-section">
          <div className="mdi-section-head"><b>Stores data point</b></div>
          <DataPicker spec={spec} format={format} value={c.data} used={used} onChange={(data) => set({ data })} />
        </div>
      )}
    </>
  );
}

function Overview({ doc, spec, used, format }) {
  const total = (spec.data || []).length;
  const stored = (spec.data || []).filter((d) => used[d.id] > 0).length;
  const cols = doc.entities.reduce((n, e) => n + e.columns.length, 0);
  return (
    <div className="mdi-overview">
      <div className="mdi-stats">
        <span><b>{doc.entities.length}</b>{format === 'nosql' ? ' tables' : ' tables'}</span>
        <span><b>{cols}</b> columns</span>
        <span><b>{stored}/{total}</b> data points stored</span>
      </div>
      <div className="mdi-progress"><i style={{ width: `${total ? (stored / total) * 100 : 0}%` }} /></div>
      <h4>Build it your way</h4>
      <ul className="mdi-tips">
        <li><b>Add a table</b> — double-click the canvas, or press <kbd>T</kbd>.</li>
        <li><b>Add columns</b> — drag a data point from the brief onto a table, or press <kbd>C</kbd> with a table selected.</li>
        {format !== 'nosql' && <li><b>Foreign key</b> — drag a table’s <kbd>⇢</kbd> onto its parent (copies the parent’s key), or a column’s dot onto the exact column.</li>}
        <li><b>Edit anything</b> — click a table, column or line; everything is in this panel.</li>
        <li><b>Notes</b> — press <kbd>N</kbd> to record an assumption next to your model.</li>
      </ul>
      <h4>Shortcuts</h4>
      <dl className="mdi-keys">
        <dt><kbd>⌘Z</kbd> / <kbd>⇧⌘Z</kbd></dt><dd>Undo / redo</dd>
        <dt><kbd>Del</kbd></dt><dd>Delete selection</dd>
        <dt><kbd>⌘D</kbd></dt><dd>Duplicate table</dd>
        <dt><kbd>F</kbd></dt><dd>Fit to screen</dd>
        <dt><kbd>⌘</kbd> + scroll</dt><dd>Zoom</dd>
        <dt>Drag empty space</dt><dd>Pan</dd>
      </dl>
    </div>
  );
}

export default function Inspector({ doc, format, spec, selection, change, select, used }) {
  const entity = selection && doc.entities.find((e) => e.id === (selection.type === 'column' ? selection.entity : selection.id));
  if (selection?.type === 'column' && entity) {
    const column = entity.columns.find((c) => c.id === selection.id);
    if (column) return <ColumnPanel doc={doc} entity={entity} column={column} format={format} spec={spec} change={change} select={select} used={used} />;
  }
  if (selection?.type === 'entity' && entity) return <EntityPanel doc={doc} entity={entity} format={format} spec={spec} change={change} select={select} />;
  if (selection?.type === 'link') {
    const [eid, cid] = selection.id.split(':');
    const child = doc.entities.find((e) => e.id === eid);
    const col = child?.columns.find((c) => c.id === cid);
    const parent = col?.ref && doc.entities.find((e) => e.id === col.ref.entity);
    const pcol = parent?.columns.find((c) => c.id === col.ref.column);
    if (col && parent) {
      return (
        <>
          <div className="mdi-head"><span className="mdi-eyebrow">Relationship</span></div>
          <p className="mdi-rel"><code>{child.name}.{col.name}</code> → <code>{parent.name}.{pcol?.name}</code></p>
          <p className="mdi-note">Many {child.name} rows can point at one {parent.name} row{col.nn || col.pk ? '' : ' (optional — the column allows NULL)'}.</p>
          <div className="mdi-actions mdi-actions-row">
            <button type="button" onClick={() => select({ type: 'column', entity: child.id, id: col.id })}>Edit column</button>
            <button type="button" className="is-danger" onClick={() => { change(setRef(doc, child.id, col.id, undefined)); select(null); }}>Remove reference</button>
          </div>
        </>
      );
    }
  }
  if (selection?.type === 'note' && (doc.notes || []).some((n) => n.id === selection.id)) {
    return (
      <>
        <div className="mdi-head"><span className="mdi-eyebrow">Note</span></div>
        <p className="mdi-note">Notes are for you and reviewers — they are not graded.</p>
        <div className="mdi-actions mdi-actions-row"><button type="button" className="is-danger" onClick={() => { change(removeNote(doc, selection.id)); select(null); }}>Delete note</button></div>
      </>
    );
  }
  return <Overview doc={doc} spec={spec} used={used} format={format} />;
}
