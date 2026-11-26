// ---------------------------------------------------------------------------
// The internals board (answer type 4). The left side shows what the engine
// sees — an interleaved schedule, a lock-request log or a recovery log — laid
// out the way a textbook would. The right side is a graph the learner draws
// (drag from one transaction to another to add an edge, click an edge to
// remove it, drag nodes to tidy) plus the answer fields the case asks for.
//   answer: { edges: [[from, to]…], fields: { [id]: value }, layout: { [node]: {x, y} } }
// ---------------------------------------------------------------------------
import { useEffect, useMemo, useRef, useState } from 'react';

const OP_LABEL = { R: 'read', W: 'write', C: 'commit', A: 'abort', S: 'lock-S', X: 'lock-X', U: 'unlock' };
const R = 30;

function Timeline({ ops, nodes }) {
  return (
    <div className="mdb-table-wrap">
      <table className="mdb-table">
        <thead><tr><th>step</th>{nodes.map((n) => <th key={n}>{n}</th>)}</tr></thead>
        <tbody>
          {ops.map(([t, op, item], i) => (
            <tr key={i}>
              <td className="mdb-step">{i + 1}</td>
              {nodes.map((n) => (
                <td key={n}>{n === t && <span className={`mdb-op is-${op}`}>{OP_LABEL[op] || op}{item ? <b>{item}</b> : null}</span>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecoveryLog({ log }) {
  return (
    <div className="mdb-table-wrap">
      <table className="mdb-table mdb-log">
        <thead><tr><th>LSN</th><th>txn</th><th>record</th><th>detail</th></tr></thead>
        <tbody>
          {log.map((r) => (
            <tr key={r.lsn} className={`is-${r.type}`}>
              <td className="mdb-step">{r.lsn}</td>
              <td>{r.txn || '—'}</td>
              <td><span className={`mdb-op is-${r.type}`}>{r.type}</span></td>
              <td className="mdb-detail">
                {r.page && <>page <b>{r.page}</b></>}
                {r.type === 'checkpoint' && <>active: <b>{(r.att || []).join(', ') || '—'}</b> · dirty pages: <b>{Object.entries(r.dpt || {}).map(([p, l]) => `${p}@${l}`).join(', ') || '—'}</b></>}
              </td>
            </tr>
          ))}
          <tr className="is-crash"><td colSpan={4}>⚡ crash</td></tr>
        </tbody>
      </table>
    </div>
  );
}

function circle(nodes, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const rad = Math.min(w, h) / 2 - R - 24;
  return Object.fromEntries(nodes.map((n, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / nodes.length;
    return [n, { x: Math.round(cx + rad * Math.cos(a)), y: Math.round(cy + rad * Math.sin(a)) }];
  }));
}

function Graph({ nodes, value, onChange, readOnly }) {
  const W = 520;
  const H = 360;
  const svg = useRef(null);
  const layout = useMemo(() => ({ ...circle(nodes, W, H), ...(value.layout || {}) }), [nodes, value.layout]);
  const [drag, setDrag] = useState(null); // { kind: 'move'|'edge', node, x, y }
  const edges = value.edges || [];

  const point = (e) => {
    const r = svg.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const nodeAt = (p) => nodes.find((n) => Math.hypot(layout[n].x - p.x, layout[n].y - p.y) <= R + 4);

  useEffect(() => {
    if (!drag) return undefined;
    const move = (e) => setDrag((d) => ({ ...d, ...point(e), moved: true }));
    const up = (e) => {
      const p = point(e);
      setDrag(null);
      if (drag.kind === 'move' && drag.moved) onChange({ ...value, layout: { ...(value.layout || {}), [drag.node]: { x: Math.round(p.x), y: Math.round(p.y) } } });
      if (drag.kind === 'edge') {
        const to = nodeAt(p);
        if (to && to !== drag.node && !edges.some(([a, b]) => a === drag.node && b === to)) onChange({ ...value, edges: [...edges, [drag.node, to]] });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.kind, drag?.node]);

  const pos = (n) => (drag?.kind === 'move' && drag.node === n && drag.moved ? drag : layout[n]);
  const arrow = (a, b, bend) => {
    const p = pos(a);
    const q = pos(b);
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const sx = p.x + ux * R;
    const sy = p.y + uy * R;
    const ex = q.x - ux * (R + 6);
    const ey = q.y - uy * (R + 6);
    const mx = (sx + ex) / 2 - uy * bend;
    const my = (sy + ey) / 2 + ux * bend;
    return `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;
  };

  return (
    <svg ref={svg} className="mdb-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Transaction graph">
      <defs>
        <marker id="mdb-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" /></marker>
      </defs>
      {edges.map(([a, b], i) => {
        if (!layout[a] || !layout[b]) return null;
        const twin = edges.some(([x, y]) => x === b && y === a);
        const d = arrow(a, b, twin ? 26 : 0);
        return (
          <g key={`${a}-${b}`} className="mdb-edge" onClick={() => !readOnly && onChange({ ...value, edges: edges.filter((_, j) => j !== i) })}>
            <path d={d} className="mdb-edge-hit" />
            <path d={d} className="mdb-edge-line" markerEnd="url(#mdb-arrow)" />
            <title>{a} → {b}{readOnly ? '' : ' (click to remove)'}</title>
          </g>
        );
      })}
      {drag?.kind === 'edge' && <path className="mdb-edge-draft" d={`M ${layout[drag.node].x} ${layout[drag.node].y} L ${drag.x} ${drag.y}`} />}
      {nodes.map((n) => {
        const p = pos(n);
        return (
          <g key={n} className={`mdb-node${drag?.node === n ? ' is-active' : ''}`} transform={`translate(${p.x} ${p.y})`}
            onPointerDown={(e) => {
              if (readOnly) return;
              e.preventDefault();
              setDrag({ kind: e.shiftKey ? 'move' : 'edge', node: n, ...point(e) });
            }}>
            <circle r={R} />
            <text textAnchor="middle" dy="5">{n}</text>
            {!readOnly && (
              <circle r="9" cx={R - 4} cy={-R + 4} className="mdb-grip"
                onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setDrag({ kind: 'move', node: n, ...point(e) }); }}>
                <title>Drag to move {n}</title>
              </circle>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function FieldInput({ field, value, onChange, readOnly }) {
  if (field.kind === 'pick') {
    return (
      <div className="mdb-chips">
        {field.options.map((o) => <button key={o} type="button" disabled={readOnly} className={value === o ? 'is-on' : ''} onClick={() => onChange(o)}>{o}</button>)}
      </div>
    );
  }
  if (field.kind === 'set') {
    const set = Array.isArray(value) ? value : [];
    return (
      <div className="mdb-chips">
        {field.options.map((o) => (
          <button key={o} type="button" disabled={readOnly} className={set.includes(o) ? 'is-on' : ''}
            onClick={() => onChange(set.includes(o) ? set.filter((x) => x !== o) : [...set, o])}>{o}</button>
        ))}
      </div>
    );
  }
  if (field.kind === 'number') {
    return <input className="mdb-number" type="number" disabled={readOnly} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} placeholder="e.g. 40" />;
  }
  // sequence: click options in order; the sequence shows numbered, × removes.
  const seq = Array.isArray(value) ? value : [];
  const rest = field.options.filter((o) => !seq.map(String).includes(String(o)));
  return (
    <div className="mdb-seq">
      <div className="mdb-seq-line">
        {seq.length ? seq.map((o, i) => (
          <span key={o} className="mdb-seq-item"><i>{i + 1}</i>{o}{!readOnly && <button type="button" onClick={() => onChange(seq.filter((x) => x !== o))} aria-label={`Remove ${o}`}>×</button>}</span>
        )) : <span className="mdb-seq-empty">Empty{field.id === 'order' ? ' — leave it empty if no serial order exists' : ''}</span>}
      </div>
      {!readOnly && rest.length > 0 && (
        <div className="mdb-chips is-pool">
          {rest.map((o) => <button key={o} type="button" onClick={() => onChange([...seq, o])}>+ {o}</button>)}
          {seq.length > 0 && <button type="button" className="is-clear" onClick={() => onChange([])}>Clear</button>}
        </div>
      )}
    </div>
  );
}

const TASK_COPY = {
  precedence: { left: 'Schedule', graph: 'Precedence graph', how: 'Drag from Ti to Tj to add Ti → Tj. Click an edge to remove it. Drag the small dot (or shift-drag) to move a node.' },
  waitfor: { left: 'Lock requests', graph: 'Wait-for graph', how: 'Drag from the waiting transaction to the one it waits for. Click an edge to remove it.' },
  aries: { left: 'Write-ahead log', graph: null, how: null },
};

export default function Board({ spec, value, onChange, readOnly = false }) {
  const copy = TASK_COPY[spec.task] || TASK_COPY.precedence;
  const fields = value.fields || {};
  return (
    <div className="mdb">
      <section className="mdb-source">
        <h3>{copy.left}</h3>
        {spec.task === 'aries' ? <RecoveryLog log={spec.log || []} /> : <Timeline ops={spec.task === 'waitfor' ? spec.locks : spec.ops} nodes={spec.nodes || []} />}
      </section>
      <section className="mdb-work">
        {copy.graph && (
          <div className="mdb-graph-box">
            <div className="mdb-graph-head">
              <h3>{copy.graph}</h3>
              <span>{(value.edges || []).length} edge{(value.edges || []).length === 1 ? '' : 's'}</span>
              {!readOnly && (value.edges || []).length > 0 && <button type="button" className="pf-text-btn" onClick={() => onChange({ ...value, edges: [] })}>Clear edges</button>}
            </div>
            <Graph nodes={spec.nodes || []} value={value} onChange={onChange} readOnly={readOnly} />
            {!readOnly && <p className="mdb-how">{copy.how}</p>}
          </div>
        )}
        <div className="mdb-fields">
          {(spec.fields || []).map((f) => (
            <div key={f.id} className="mdb-field">
              <span className="mdi-label">{f.label}</span>
              <FieldInput field={f} value={fields[f.id]} readOnly={readOnly} onChange={(v) => onChange({ ...value, fields: { ...fields, [f.id]: v } })} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
