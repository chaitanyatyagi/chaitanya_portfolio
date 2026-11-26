// ---------------------------------------------------------------------------
// DataDrill's own schema canvas (no diagram library). An infinite, pannable,
// zoomable board of table cards:
//   • drag a card by its header; scroll / drag the background to pan;
//     ⌘/Ctrl + wheel (or the buttons) to zoom
//   • click a card or a column to edit it in the inspector
//   • drag a column's dot onto another table's column → that column references it
//   • drag a table's ⇢ handle onto another table → foreign-key columns copying
//     the target's primary key are added
//   • drop a data point from the brief onto a card → a column storing it
//   • foreign keys are drawn as lines with crow's-foot (many) and bar (one) ends
// Geometry is computed from the document (fixed card width and row height),
// so lines never depend on measuring the DOM.
// ---------------------------------------------------------------------------
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CARD_W, HEAD_H, ROW_H } from './doc.js';

const KIND_LABEL = { table: 'Table', collection: 'Collection', fact: 'Fact', dim: 'Dimension', scd2: 'Dimension · SCD2' };
const SYSTEM_LABEL = { '#sk': 'surrogate key', '#from': 'valid from', '#to': 'valid to', '#current': 'is current', '#loaded': 'load time' };

function rowY(e, colIdx) { return e.y + HEAD_H + colIdx * ROW_H + ROW_H / 2; }

// Orthogonal-ish bezier between a child column and its parent column.
function linkPath(child, ci, parent, pi) {
  const cy = rowY(child, ci);
  const py = rowY(parent, pi);
  const rightward = parent.x > child.x + CARD_W / 2;
  const sx = rightward ? child.x + CARD_W : child.x;
  const ex = rightward ? parent.x : parent.x + CARD_W;
  const dir = rightward ? 1 : -1;
  if (child.id === parent.id) {
    const x = child.x + CARD_W;
    return { d: `M ${x} ${cy} C ${x + 60} ${cy}, ${x + 60} ${py}, ${x} ${py}`, sx: x, sy: cy, ex: x, ey: py, dir: 1, edir: -1 };
  }
  const bend = Math.max(50, Math.abs(ex - sx) / 2);
  return { d: `M ${sx} ${cy} C ${sx + dir * bend} ${cy}, ${ex - dir * bend} ${py}, ${ex} ${py}`, sx, sy: cy, ex, ey: py, dir, edir: -dir };
}

// Crow's foot at the child (many) end, a bar at the parent (one) end.
function LinkEnds({ p, optional }) {
  const { sx, sy, ex, ey, dir, edir } = p;
  const f = 12 * dir;
  const b = 10 * edir;
  return (
    <>
      <path d={`M ${sx + f} ${sy} L ${sx} ${sy - 7} M ${sx + f} ${sy} L ${sx} ${sy + 7} M ${sx + f} ${sy} L ${sx} ${sy}`} />
      {optional ? <circle cx={sx + f * 1.6} cy={sy} r="4" className="mds-link-ring" /> : <path d={`M ${sx + f * 1.5} ${sy - 7} L ${sx + f * 1.5} ${sy + 7}`} />}
      <path d={`M ${ex + b} ${ey - 7} L ${ex + b} ${ey + 7} M ${ex + b * 1.5} ${ey - 7} L ${ex + b * 1.5} ${ey + 7}`} />
    </>
  );
}

export default function SchemaCanvas({
  doc, format, dataLabel, selection, onSelect, onMoveEntity, onMoveNote, onLinkColumn, onLinkTables,
  onAddAt, onNoteText, readOnly = false, view, setView, dropData,
}) {
  const wrap = useRef(null);
  const [drag, setDrag] = useState(null); // { kind: 'card'|'note'|'pan'|'link'|'tablelink', … }
  const [live, setLive] = useState(null); // live positions while dragging
  const viewRef = useRef(view);
  viewRef.current = view;

  const byId = useMemo(() => Object.fromEntries(doc.entities.map((e) => [e.id, live?.moved && live.id === e.id ? { ...e, x: live.x, y: live.y } : e])), [doc.entities, live]);
  const toWorld = useCallback((cx, cy) => {
    const r = wrap.current.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k };
  }, []);

  // Wheel: pan, or zoom around the pointer with ⌘ / Ctrl (and trackpad pinch).
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const k = Math.min(2, Math.max(0.3, v.k * Math.exp(-e.deltaY * 0.0025)));
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        setView({ k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k });
      } else {
        setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setView]);

  // One pointer-move / pointer-up pair handles every drag type.
  useEffect(() => {
    if (!drag) return undefined;
    const move = (e) => {
      if (drag.kind === 'pan') { setView({ ...viewRef.current, x: drag.vx + e.clientX - drag.sx, y: drag.vy + e.clientY - drag.sy }); return; }
      const w = toWorld(e.clientX, e.clientY);
      if (drag.kind === 'card' || drag.kind === 'note') setLive({ id: drag.id, x: Math.round(w.x - drag.ox), y: Math.round(w.y - drag.oy), moved: true });
      else setLive({ id: drag.id, px: w.x, py: w.y, over: document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-col],[data-entity]') });
    };
    const up = (e) => {
      const l = live;
      setDrag(null);
      setLive(null);
      if ((drag.kind === 'card' && l?.moved)) onMoveEntity(drag.id, l.x, l.y);
      if ((drag.kind === 'note' && l?.moved)) onMoveNote(drag.id, l.x, l.y);
      if (drag.kind === 'link' || drag.kind === 'tablelink') {
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-col],[data-entity]');
        if (!target) return;
        const [eid, cid] = (target.getAttribute('data-col') || '').split(':');
        const targetEntity = eid || target.getAttribute('data-entity');
        if (drag.kind === 'link') onLinkColumn(drag.id, drag.col, targetEntity, cid || null);
        else if (targetEntity !== drag.id) onLinkTables(drag.id, targetEntity);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [drag, live, toWorld, setView, onMoveEntity, onMoveNote, onLinkColumn, onLinkTables]);

  const startCard = (e, ent, kind = 'card') => {
    if (readOnly || e.button !== 0) return;
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    setDrag({ kind, id: ent.id, ox: w.x - ent.x, oy: w.y - ent.y });
    onSelect(kind === 'note' ? { type: 'note', id: ent.id } : { type: 'entity', id: ent.id });
  };

  const links = [];
  for (const child of Object.values(byId)) {
    child.columns.forEach((c, ci) => {
      const parent = c.ref && byId[c.ref.entity];
      if (!parent) return;
      const pi = parent.columns.findIndex((x) => x.id === c.ref.column);
      if (pi < 0) return;
      links.push({ key: `${child.id}:${c.id}`, child, col: c, p: linkPath(child, ci, parent, pi), optional: !c.nn && !c.pk });
    });
  }

  const selectedLink = selection?.type === 'link' ? selection.id : null;
  const keyMark = (e, c) => {
    if (format === 'nosql') {
      const marks = [];
      if ((e.partition || []).includes(c.id)) marks.push(<b key="p" className="is-part">PART</b>);
      if (e.sort === c.id) marks.push(<b key="s" className="is-sort">SORT</b>);
      return marks;
    }
    const marks = [];
    if (c.pk) marks.push(<b key="pk" className="is-pk">PK</b>);
    if (c.ref) marks.push(<b key="fk" className="is-fk">FK</b>);
    if (c.uq || (e.uniques || []).some((u) => u.includes(c.id))) marks.push(<b key="uq" className="is-uq">UQ</b>);
    return marks;
  };

  return (
    <div
      ref={wrap}
      className={`mds-canvas${drag?.kind === 'pan' ? ' is-panning' : ''}`}
      onPointerDown={(e) => {
        if (e.target !== wrap.current && !e.target.classList.contains('mds-world')) return;
        onSelect(null);
        setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y });
      }}
      onDoubleClick={(e) => {
        if (readOnly || (e.target !== wrap.current && !e.target.classList.contains('mds-world'))) return;
        const w = toWorld(e.clientX, e.clientY);
        onAddAt(w.x - CARD_W / 2, w.y - 20);
      }}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${22 * view.k}px ${22 * view.k}px` }}
    >
      <div className="mds-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="mds-links" width="1" height="1" overflow="visible">
          {links.map(({ key, p, optional }) => (
            <g key={key} className={`mds-link${selectedLink === key ? ' is-selected' : ''}`}
              onPointerDown={(e) => { e.stopPropagation(); onSelect({ type: 'link', id: key }); }}>
              <path d={p.d} className="mds-link-hit" />
              <path d={p.d} className="mds-link-line" />
              <LinkEnds p={p} optional={optional} />
            </g>
          ))}
          {drag && (drag.kind === 'link' || drag.kind === 'tablelink') && live?.px != null && (() => {
            const src = byId[drag.id];
            const ci = drag.kind === 'link' ? src.columns.findIndex((c) => c.id === drag.col) : -1;
            const sy = ci >= 0 ? rowY(src, ci) : src.y + HEAD_H / 2;
            const sx = src.x + CARD_W;
            return <path className="mds-link-draft" d={`M ${sx} ${sy} C ${sx + 80} ${sy}, ${live.px - 80} ${live.py}, ${live.px} ${live.py}`} />;
          })()}
        </svg>

        {(doc.notes || []).map((n) => {
          const pos = live?.moved && live.id === n.id ? live : n;
          return (
            <div key={n.id} className={`mds-note${selection?.type === 'note' && selection.id === n.id ? ' is-selected' : ''}`} style={{ left: pos.x, top: pos.y }}>
              <div className="mds-note-grip" onPointerDown={(e) => startCard(e, n, 'note')}>Note</div>
              <textarea value={n.text} readOnly={readOnly} placeholder="Assumptions, trade-offs…" onChange={(e) => onNoteText(n.id, e.target.value)}
                onPointerDown={(e) => { e.stopPropagation(); onSelect({ type: 'note', id: n.id }); }} />
            </div>
          );
        })}

        {Object.values(byId).map((e) => {
          const sel = selection?.type === 'entity' && selection.id === e.id;
          const colSel = selection?.type === 'column' && selection.entity === e.id ? selection.id : null;
          const isTarget = live?.over && (live.over.getAttribute('data-entity') === e.id || live.over.getAttribute('data-col')?.startsWith(`${e.id}:`));
          const dropOver = dropData?.over === e.id;
          return (
            <div key={e.id} data-entity={e.id}
              className={`mds-card is-${e.kind || 'table'}${sel ? ' is-selected' : ''}${isTarget || dropOver ? ' is-target' : ''}`}
              style={{ left: e.x, top: e.y, width: CARD_W }}>
              <div className="mds-card-head" onPointerDown={(ev) => startCard(ev, e)}>
                <span className="mds-card-name">{e.name || 'unnamed'}</span>
                <span className="mds-card-kind">{KIND_LABEL[e.kind] || 'Table'}</span>
                {!readOnly && format !== 'nosql' && (
                  <button type="button" className="mds-card-link" title="Drag onto another table to add a foreign key to it"
                    onPointerDown={(ev) => { ev.stopPropagation(); const w = toWorld(ev.clientX, ev.clientY); setDrag({ kind: 'tablelink', id: e.id }); setLive({ id: e.id, px: w.x, py: w.y }); }}>⇢</button>
                )}
              </div>
              {e.columns.map((c) => (
                <div key={c.id} data-col={`${e.id}:${c.id}`} className={`mds-col${colSel === c.id ? ' is-selected' : ''}`}
                  onPointerDown={(ev) => { ev.stopPropagation(); onSelect({ type: 'column', entity: e.id, id: c.id }); }}>
                  <span className="mds-col-marks">{keyMark(e, c)}</span>
                  <span className="mds-col-name">{c.name}</span>
                  <span className="mds-col-type">{c.type}{c.nn || c.pk ? '' : '?'}</span>
                  <span className={`mds-col-link${c.data ? ' is-linked' : c.ref ? ' is-ref' : ''}`}
                    title={c.data ? `Stores: ${dataLabel[c.data] || SYSTEM_LABEL[c.data] || c.data}` : c.ref ? 'Foreign key' : 'Not linked to a data point'}>
                    {c.data ? '●' : c.ref ? '↗' : '○'}
                  </span>
                  {!readOnly && format !== 'nosql' && (
                    <span className="mds-col-dot" title="Drag onto the column this one references"
                      onPointerDown={(ev) => { ev.stopPropagation(); const w = toWorld(ev.clientX, ev.clientY); setDrag({ kind: 'link', id: e.id, col: c.id }); setLive({ id: e.id, px: w.x, py: w.y }); }} />
                  )}
                </div>
              ))}
              {!e.columns.length && <div className="mds-col-empty">Drop data points here, or add a column</div>}
              {format === 'nosql' && (e.gsis || []).length > 0 && (
                <div className="mds-card-foot">{e.gsis.length} index{e.gsis.length > 1 ? 'es' : ''}: {e.gsis.map((g) => g.name).join(', ')}</div>
              )}
            </div>
          );
        })}
      </div>

      {!doc.entities.length && !readOnly && (
        <div className="mds-empty">
          <b>Your canvas is empty.</b>
          <span>Double-click anywhere (or press <kbd>T</kbd>) to add a table, then drag data points from the brief onto it.</span>
        </div>
      )}
    </div>
  );
}
