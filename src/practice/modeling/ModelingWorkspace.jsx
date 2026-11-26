// ---------------------------------------------------------------------------
// The Data Modeling studio (docs §13.2) — the workspace for every case on the
// data-modeling track. Three panes:
//   brief (left)      the scenario, the data points to store (drag them onto
//                     the canvas), the rules / workload, hints, attempts, solution
//   canvas (centre)   SchemaCanvas for relational / warehouse / NoSQL answers,
//                     Board for internals answers; results slide up from below
//   inspector (right) edits the selection on the canvas
// The answer is one JSON document (doc.js); Check runs the visible checks in
// the browser with shared/grader/model.js, Submit grades every check on the
// server with the same code. Nothing here is AI — every check is computed.
// ---------------------------------------------------------------------------
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PlatformLayout, Icon, BrandMark } from '../../platform/Shell.jsx';
import { api } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { renderModuleHtml } from '../../learn/components.jsx';
import { buildPayload, verdictOf } from '../../../shared/grader/payload.js';
import { pointsFor, ordinal } from '../../../shared/grader/points.js';
import { runTests } from '../runner/client.js';
import { loadDraft, saveDraft, clearDraft } from '../store.js';
import { Difficulty } from '../ui.jsx';
import SchemaCanvas from './SchemaCanvas.jsx';
import Inspector, { SYSTEM_PURPOSE } from './Inspector.jsx';
import Board from './Board.jsx';
import {
  CARD_W, parseDoc, useHistory, addEntity, addColumn, removeEntity, removeColumn, duplicateEntity,
  linkTables, setRef, updateEntity, addNote, updateNote, removeNote, autoLayout, entityHeight, toSQL, KIND_DEFAULT,
} from './doc.js';
import { TYPE_BY_ID, ENGINE_LABEL } from './types.js';
import './modeling.css';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = IS_MAC ? '⌘' : 'Ctrl';
const html = (text) => ({ __html: renderModuleHtml(text || '') });
const SUBMIT_POLL_MS = [500, 500, 750, 1000, 1000, 1500, 2000];
const SUBMIT_TIMEOUT_MS = 120_000;
const DRAFT_SAVE_MS = 1500;
const tone = (v) => (v === 'Accepted' || v === 'Examples Passed' ? 'good' : 'bad');

// Layout prefs survive reloads: how wide the brief is, and whether the
// inspector stays open with nothing selected.
const BRIEF_KEY = 'dd:mdw-brief-w';
const INSPECTOR_KEY = 'dd:mdw-inspector';
const BRIEF_MIN = 320;
const BRIEF_DEFAULT = 460;
const readPref = (k, fallback) => { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } };
const writePref = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const briefMax = () => Math.max(BRIEF_MIN, Math.min(760, Math.round((typeof window !== 'undefined' ? window.innerWidth : 1440) * 0.55)));

function parseBoard(text) {
  try {
    const d = JSON.parse(text || '{}');
    return { edges: Array.isArray(d.edges) ? d.edges : [], fields: d.fields && typeof d.fields === 'object' ? d.fields : {}, ...(d.layout ? { layout: d.layout } : {}) };
  } catch {
    return { edges: [], fields: {} };
  }
}

function guessType(d, format) {
  if (format === 'nosql') return d.measure || /count|total|amount|price|qty|score/i.test(d.id) ? 'number' : 'string';
  if (d.measure) return /qty|count|seats|quantity/i.test(d.id) ? 'int' : 'numeric(12,2)';
  if (/(^|_)(at|time|ts)$|timestamp/i.test(d.id)) return 'timestamptz';
  if (/date|day|dob|birth/i.test(d.id)) return 'date';
  if (/(^|_)(id|no|number)$/i.test(d.id)) return 'text';
  if (/^is_|flag|active/i.test(d.id)) return 'boolean';
  return 'text';
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}

// ---- brief panel ---------------------------------------------------------------------

function BriefTab({ problem, state, contest, format }) {
  const type = TYPE_BY_ID[format];
  const next = state.attempts + 1;
  const worth = pointsFor(problem.points, next, { revealedBeforeSolve: state.revealed });
  return (
    <div className="mdw-doc">
      <div className="mdw-kicker">
        <span>{type?.name}</span>
        {problem.spec.engine && <span>· {ENGINE_LABEL[problem.spec.engine] || problem.spec.engine}</span>}
        {problem.spec.target && format === 'schema' && <span>· target {problem.spec.target}</span>}
      </div>
      <h1 className="mdw-title">{problem.title}</h1>
      <div className="mdw-tags">
        <Difficulty level={problem.difficulty} />
        <span>{problem.topics.join(' · ')}</span>
        {problem.domains?.length > 0 && <span className="mdw-faint">{problem.domains.join(' · ')}</span>}
        {state.status === 'solved' && <span className="mdw-solved">✓ Solved</span>}
      </div>
      {contest ? (
        <div className="mdw-points">Worth <b>{contest.points}</b> contest points.</div>
      ) : state.status === 'solved' ? (
        <div className="mdw-points is-done">You earned <b>{state.points}</b> of {problem.points} points.</div>
      ) : (
        <div className="mdw-points">{state.revealed ? <>You viewed the solution, so this now earns <b>0 points</b>.</> : <>Your {ordinal(next)} attempt is worth <b>{worth}</b> points if Accepted.</>}</div>
      )}
      <div className="pf-prose pf-prose-sm mdw-prose" dangerouslySetInnerHTML={html(problem.description)} />
      <div className="mdw-graded">
        <h3>What is graded</h3>
        <ul>
          {problem.examples.map((t) => <li key={t.name}><span className="mdw-dot is-visible" />{t.name}<em>Check & Submit</em></li>)}
          {problem.hiddenCount > 0 && <li><span className="mdw-dot" />{problem.hiddenCount} more check{problem.hiddenCount === 1 ? '' : 's'}<em>Submit only</em></li>}
        </ul>
        <p>Every check is computed from your model — any correct design passes, not just the reference one.</p>
      </div>
    </div>
  );
}

function DataTab({ spec, used, format, onStartDrag, onAdd, canAdd }) {
  const groups = useMemo(() => {
    const out = {};
    for (const d of spec.data || []) (out[d.group] ||= []).push(d);
    return out;
  }, [spec.data]);
  const total = (spec.data || []).length;
  const stored = (spec.data || []).filter((d) => used[d.id]).length;
  return (
    <div className="mdw-doc">
      <p className="mdw-lead">The business facts your model must store. <b>Drag one onto a table</b> to add a column that holds it (or onto empty canvas for a new table). Names, types and extra columns are yours to choose.</p>
      <div className="mdw-meter"><span><b>{stored}</b> of {total} stored</span><div className="mdi-progress"><i style={{ width: `${total ? (stored / total) * 100 : 0}%` }} /></div></div>
      {Object.entries(groups).map(([g, items]) => (
        <div key={g} className="mdw-dgroup">
          <h4>{g}</h4>
          {items.map((d) => (
            <div key={d.id} className={`mdw-dp${used[d.id] ? ' is-stored' : ''}`} onPointerDown={(e) => onStartDrag(e, d)}>
              <span className="mdw-dp-grip" aria-hidden="true">⠿</span>
              <span className="mdw-dp-label">{d.label}</span>
              <span className="mdw-dp-flags">
                {d.measure && <em>measure</em>}{d.history && <em>keep history</em>}{d.card === 'low' && <em>few values</em>}{d.optional && <em>optional</em>}
              </span>
              <span className="mdw-dp-state" title={used[d.id] ? `Stored in ${used[d.id]} column${used[d.id] > 1 ? 's' : ''}` : 'Not stored yet'}>{used[d.id] ? (used[d.id] > 1 ? `×${used[d.id]}` : '✓') : ''}</span>
              {canAdd && <button type="button" className="mdw-dp-add" title="Add to the selected table" onPointerDown={(e) => e.stopPropagation()} onClick={() => onAdd(d)}>+</button>}
            </div>
          ))}
        </div>
      ))}
      {format !== 'nosql' && (
        <div className="mdw-dgroup">
          <h4>Technical columns</h4>
          <p className="mdw-faint">Not business facts — link a column to one of these in the inspector when your design needs it.</p>
          <div className="mdw-tech">{Object.values(SYSTEM_PURPOSE).map((l) => <span key={l}>{l}</span>)}</div>
        </div>
      )}
    </div>
  );
}

function RulesTab({ spec, format }) {
  const label = Object.fromEntries((spec.data || []).map((d) => [d.id, d.label]));
  const names = (ids) => (ids || []).map((id) => label[id] || id).join(', ');
  return (
    <div className="mdw-doc">
      {(spec.rules || []).length > 0 && (
        <section className="mdw-rules">
          <h3>Business rules</h3>
          <p className="mdw-faint">What is always true in this business. Your keys and table split must respect them.</p>
          <ol>{spec.rules.map((r, i) => <li key={i}>{r.text}</li>)}</ol>
        </section>
      )}
      {(spec.never || []).length > 0 && (
        <section className="mdw-rules is-never">
          <h3>Must never happen</h3>
          <p className="mdw-faint">The database itself must make these impossible — with keys or UNIQUE constraints, not application code.</p>
          <ol>{spec.never.map((r, i) => <li key={i}>{r.text}</li>)}</ol>
        </section>
      )}
      {(spec.queries || []).length > 0 && (
        <section className="mdw-rules">
          <h3>{format === 'warehouse' ? 'Reports' : 'Workload'}</h3>
          <table className="mdw-qtable">
            <thead><tr><th>Query</th><th>Joins</th>{spec.queries.some((q) => q.filter) && <th>Filter → sort</th>}</tr></thead>
            <tbody>
              {spec.queries.map((q, i) => (
                <tr key={i}>
                  <td>{q.text}<small>needs {names(q.needs)}</small></td>
                  <td className="mdw-num">≤ {q.maxJoins}</td>
                  {spec.queries.some((x) => x.filter) && <td>{q.filter ? <>{names(q.filter)}{q.sort ? <> → <b>{label[q.sort] || q.sort}</b></> : ''}</> : '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {(spec.patterns || []).length > 0 && (
        <section className="mdw-rules">
          <h3>Access patterns</h3>
          <p className="mdw-faint">Each must be served by one query on one table or index: equality on the partition key, an optional range on the sort key.</p>
          <ol className="mdw-patterns">
            {spec.patterns.map((p, i) => (
              <li key={i}>
                <b>{p.text}</b>
                <span><i>given</i> {names(p.equals)}{p.range ? <> · <i>range over</i> {label[p.range] || p.range}</> : ''} · <i>returns</i> {names(p.returns)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {format === 'board' && <p className="mdw-faint">Everything you need is on the board.</p>}
    </div>
  );
}

function HintsTab({ hints }) {
  const [shown, setShown] = useState(0);
  return (
    <div className="mdw-doc">
      <p className="mdw-faint">Each hint is a bigger nudge than the last. Hints don’t affect your points.</p>
      <ol className="pf-hint-steps">
        {hints.map((h, i) => (
          <li key={i} className={i < shown ? 'is-open' : ''}>
            <span className="pf-hint-no">{i + 1}</span>
            {i < shown ? <p>{h}</p> : <p className="pf-hint-locked">Hidden</p>}
          </li>
        ))}
      </ol>
      {shown < hints.length && <button className="pf-btn pf-btn-ghost pf-btn-sm" onClick={() => setShown((n) => n + 1)}><Icon name="bulb" size={15} /> Show hint {shown + 1}</button>}
    </div>
  );
}

function AttemptsTab({ list, onLoad }) {
  if (list.loading) return <div className="mdw-doc"><span className="pf-spinner" /> Loading…</div>;
  const subs = list.data?.submissions || [];
  if (!subs.length) return <div className="mdw-doc"><p className="mdw-faint">No submissions yet. <b>Submit</b> grades every check, including hidden ones.</p></div>;
  return (
    <div className="mdw-doc">
      <div className="pf-subs">
        {subs.map((s) => (
          <div key={s.id} className="pf-sub-row">
            <span className={`pf-verdict-text is-${s.verdict ? tone(s.verdict) : 'pending'}`}>{s.verdict || 'Grading…'}</span>
            <span className="pf-meta">{s.total != null ? `${s.passed}/${s.total} checks` : '—'}{s.attemptNo ? ` · ${ordinal(s.attemptNo)} try` : ''}</span>
            <span className="pf-meta">{timeAgo(new Date(s.createdAt).getTime())}</span>
            <button className="pf-text-btn" onClick={() => onLoad(s.code)}>Load</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function SolutionTab({ solution, onReveal, viewing, onView, onUse }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!solution) {
    return (
      <div className="mdw-doc">
        <div className="pf-locked">
          <b>Solution locked</b>
          <p>Get an Accepted submission to unlock the reference model and its reasoning — or reveal it now if you’re stuck.</p>
          <p className="pf-reveal-warn">Revealing before you solve sets the points for this problem to <b>0</b>.</p>
          <button className="pf-btn pf-btn-ghost pf-btn-sm" disabled={busy}
            onClick={async () => { setBusy(true); setError(null); try { await onReveal(); } catch (e) { setError(e.message); } finally { setBusy(false); } }}>
            {busy ? 'Revealing…' : 'Reveal solution'}
          </button>
          {error && <div className="pf-form-error" style={{ marginTop: 12 }}>{error}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="mdw-doc">
      <div className="mdw-sol-actions">
        <button className={`pf-btn pf-btn-sm ${viewing ? 'pf-btn-primary' : 'pf-btn-ghost'}`} onClick={onView}>{viewing ? 'Back to my model' : 'View reference on the canvas'}</button>
        <button className="pf-text-btn" onClick={onUse}>Replace my model with it</button>
      </div>
      <h3 className="mdw-h3">Why it works</h3>
      <div className="pf-prose pf-prose-sm mdw-prose" dangerouslySetInnerHTML={html(solution.explanation)} />
    </div>
  );
}

// ---- results drawer ------------------------------------------------------------------

function Results({ run, busy, pending, onClose }) {
  if (busy) {
    return (
      <div className="mdw-results-wait">
        <span className="pf-spinner" />
        {busy === 'run' ? 'Checking your model…' : !pending ? 'Submitting…' : pending.status === 'queued' ? 'Queued for grading…' : 'Grading every check…'}
      </div>
    );
  }
  if (!run) return null;
  if (run.error) return <div className="mdw-results-error">{run.error}</div>;
  const passed = run.results.filter((r) => r.status === 'passed').length;
  return (
    <>
      <div className="mdw-results-head">
        <span className={`mdw-verdict is-${tone(run.verdict)}`}>{run.verdict}</span>
        <span className="mdw-faint">{passed} / {run.results.length} checks passed{run.mode === 'run' ? ' · visible checks only' : ''}</span>
        {run.mode === 'submit' && run.pointsAwarded > 0 && <span className="mdw-earned">+{run.pointsAwarded} points</span>}
        <button type="button" className="mdw-x" onClick={onClose} aria-label="Close results">×</button>
      </div>
      <ul className="mdw-results-list">
        {run.results.map((r, i) => (
          <li key={i} className={`is-${r.status}`}>
            <span className="mdw-rmark">{r.status === 'passed' ? '✓' : '✕'}</span>
            <span className="mdw-rname">{r.name}</span>
            {r.status !== 'passed' && r.message && <span className="mdw-rmsg">{r.message}</span>}
          </li>
        ))}
      </ul>
      {run.verdict === 'Examples Passed' && <p className="mdw-tip">The visible checks pass. Submit to grade the hidden ones too.</p>}
    </>
  );
}

// ---- workspace -----------------------------------------------------------------------

export default function ModelingWorkspace({ data, setData, track, contest = null }) {
  const { problem, state, solution } = data;
  const spec = problem.spec || {};
  const format = spec.format || 'schema';
  const isBoard = format === 'board';
  const parse = isBoard ? parseBoard : parseDoc;
  const draftKey = contest ? `contest:${contest.id}:${problem.id}` : problem.id;
  const initial = useMemo(() => loadDraft(draftKey) ?? (contest ? problem.starter : state.draft ?? problem.starter), []); // eslint-disable-line react-hooks/exhaustive-deps
  const history = useHistory(parse(initial));
  const { doc, change, undo, redo } = history;
  const submissionsList = useApi(contest ? `/contests/${contest.code}/submissions?problem=${encodeURIComponent(problem.id)}` : `/problems/${problem.id}/submissions`);

  const [tab, setTab] = useState('brief');
  const [briefOpen, setBriefOpen] = useState(true);
  const [selection, setSelection] = useState(null);
  const [view, setView] = useState({ x: 40, y: 40, k: 0.9 });
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(null);
  const [pending, setPending] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [viewRef, setViewRef] = useState(false); // viewing the reference answer
  const [flash, setFlash] = useState(null);
  const [dropData, setDropData] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [briefW, setBriefW] = useState(() => Math.min(briefMax(), Math.max(BRIEF_MIN, Number(readPref(BRIEF_KEY, BRIEF_DEFAULT)) || BRIEF_DEFAULT)));
  const [inspPinned, setInspPinned] = useState(() => Boolean(readPref(INSPECTOR_KEY, false)));
  const [resizing, setResizing] = useState(false);
  const canvasBox = useRef(null);
  const busyRef = useRef(false);

  const code = useMemo(() => JSON.stringify(doc), [doc]);
  const codeRef = useRef(code);
  codeRef.current = code;
  const reference = useMemo(() => (solution?.solution ? parse(solution.solution) : null), [solution]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = viewRef && reference ? reference : doc;

  // Which data points are stored, and how many times (directly linked columns).
  const used = useMemo(() => {
    const out = {};
    for (const e of doc.entities || []) for (const c of e.columns) if (c.data && !c.ref) out[c.data] = (out[c.data] || 0) + 1;
    return out;
  }, [doc]);
  const dataLabel = useMemo(() => Object.fromEntries((spec.data || []).map((d) => [d.id, d.label])), [spec.data]);

  const toast = useCallback((text) => { setFlash(text); setTimeout(() => setFlash((t) => (t === text ? null : t)), 3200); }, []);

  // ---- drafts: local copy on every change, server copy debounced ----
  const saveTimer = useRef(null);
  const lastSaved = useRef(initial);
  const flushDraft = useCallback((keepalive = false) => {
    clearTimeout(saveTimer.current);
    if (contest) return;
    const current = codeRef.current;
    if (current === lastSaved.current) return;
    lastSaved.current = current;
    if (keepalive) {
      fetch(`/api/problems/${problem.id}/draft`, {
        method: 'PUT', keepalive: true, credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'datadrill' },
        body: JSON.stringify({ code: current }),
      }).catch(() => {});
    } else {
      api(`/problems/${problem.id}/draft`, { method: 'PUT', body: { code: current } }).catch(() => { lastSaved.current = null; });
    }
  }, [problem.id, contest]);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    saveDraft(draftKey, code);
    clearTimeout(saveTimer.current);
    if (!contest) saveTimer.current = setTimeout(() => flushDraft(), DRAFT_SAVE_MS);
  }, [code, draftKey, contest, flushDraft]);
  useEffect(() => {
    const onHide = () => flushDraft(true);
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); clearTimeout(saveTimer.current); };
  }, [flushDraft]);

  const replaceAnswer = (text) => { history.change(parse(text)); setSelection(null); setViewRef(false); };

  // ---- view helpers ----
  const fit = useCallback((d = shown) => {
    const box = canvasBox.current?.getBoundingClientRect();
    const items = [...(d.entities || []).map((e) => ({ x: e.x, y: e.y, w: CARD_W, h: entityHeight(e) })), ...(d.notes || []).map((n) => ({ x: n.x, y: n.y, w: 220, h: 140 }))];
    if (!box || !items.length) { setView({ x: 40, y: 40, k: 0.9 }); return; }
    const minX = Math.min(...items.map((i) => i.x));
    const minY = Math.min(...items.map((i) => i.y));
    const maxX = Math.max(...items.map((i) => i.x + i.w));
    const maxY = Math.max(...items.map((i) => i.y + i.h));
    const k = Math.min(1.1, Math.max(0.35, Math.min((box.width - 80) / (maxX - minX), (box.height - 80) / (maxY - minY))));
    setView({ k, x: (box.width - (maxX - minX) * k) / 2 - minX * k, y: (box.height - (maxY - minY) * k) / 2 - minY * k });
  }, [shown]);
  useEffect(() => { if (!isBoard) requestAnimationFrame(() => fit()); }, [viewRef]); // eslint-disable-line react-hooks/exhaustive-deps

  const centre = () => {
    const box = canvasBox.current?.getBoundingClientRect();
    const w = box ? box.width : 800;
    const h = box ? box.height : 600;
    const n = (doc.entities || []).length;
    return { x: (w / 2 - view.x) / view.k - CARD_W / 2 + (n % 4) * 24, y: (h / 3 - view.y) / view.k + (n % 4) * 24 };
  };

  // ---- canvas edits ----
  const addTable = (kind = KIND_DEFAULT[format] || 'table', at = centre()) => {
    const k = format === 'nosql' && spec.engine === 'mongodb' && kind === 'table' ? 'collection' : kind;
    const r = addEntity(doc, { kind: k, x: at.x, y: at.y });
    change(r.doc);
    setSelection({ type: 'entity', id: r.id });
    setAddMenu(false);
    return r;
  };
  const addColumnTo = (entityId, d) => {
    const init = d ? { name: d.id, type: guessType(d, format), data: d.id, ...(d.optional ? {} : { nn: true }) } : { name: 'new_column' };
    const r = addColumn(doc, entityId, init);
    change(r.doc);
    setSelection({ type: 'column', entity: entityId, id: r.id });
  };
  const deleteSelection = () => {
    if (!selection) return;
    if (selection.type === 'entity') change(removeEntity(doc, selection.id));
    else if (selection.type === 'column') change(removeColumn(doc, selection.entity, selection.id));
    else if (selection.type === 'note') change(removeNote(doc, selection.id));
    else if (selection.type === 'link') { const [e, c] = selection.id.split(':'); change(setRef(doc, e, c, undefined)); }
    setSelection(null);
  };

  const onLinkColumn = (childId, colId, targetEntity, targetCol) => {
    const parent = doc.entities.find((e) => e.id === targetEntity);
    if (!parent || (childId === targetEntity && colId === targetCol)) return;
    const col = targetCol || parent.columns.find((c) => c.pk)?.id;
    if (!col) { toast(`Give ${parent.name} a primary key first, or drop on a specific column.`); return; }
    change(setRef(doc, childId, colId, { entity: targetEntity, column: col }));
    setSelection({ type: 'link', id: `${childId}:${colId}` });
  };
  const onLinkTables = (childId, parentId) => {
    const r = linkTables(doc, childId, parentId);
    if (r.error) { toast(r.error); return; }
    change(r.doc);
    toast(`Foreign key added to ${doc.entities.find((e) => e.id === childId)?.name}.`);
  };

  // ---- drag a data point from the brief ----
  const startDataDrag = (e, d) => {
    if (isBoard || viewRef || e.button !== 0) return;
    e.preventDefault();
    setDropData({ d, x: e.clientX, y: e.clientY, over: null, started: false, sx: e.clientX, sy: e.clientY });
  };
  useEffect(() => {
    if (!dropData) return undefined;
    const move = (e) => {
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-entity]')?.getAttribute('data-entity') || null;
      setDropData((s) => s && { ...s, x: e.clientX, y: e.clientY, over, started: s.started || Math.hypot(e.clientX - s.sx, e.clientY - s.sy) > 4 });
    };
    const up = (e) => {
      const s = dropData;
      setDropData(null);
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const target = el?.closest('[data-entity]')?.getAttribute('data-entity');
      if (target) { addColumnTo(target, s.d); return; }
      if (el && canvasBox.current?.contains(el)) {
        const box = canvasBox.current.getBoundingClientRect();
        const at = { x: (e.clientX - box.left - view.x) / view.k - CARD_W / 2, y: (e.clientY - box.top - view.y) / view.k - 20 };
        const kind = format === 'warehouse' ? (s.d.measure ? 'fact' : 'dim') : KIND_DEFAULT[format] || 'table';
        const r = addEntity(doc, { kind: format === 'nosql' && spec.engine === 'mongodb' ? 'collection' : kind, x: at.x, y: at.y, name: format === 'warehouse' ? `${kind === 'fact' ? 'fact' : 'dim'}_${s.d.group.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` : s.d.group.toLowerCase().replace(/[^a-z0-9]+/g, '_') });
        const c = addColumn(r.doc, r.id, { name: s.d.id, type: guessType(s.d, format), data: s.d.id, ...(s.d.optional ? {} : { nn: true }) });
        change(c.doc);
        setSelection({ type: 'entity', id: r.id });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  });

  // ---- check & submit ----
  const reveal = async () => {
    const r = await api(`/problems/${problem.id}/reveal`, { method: 'POST' });
    setData((d) => ({ ...d, solution: r.solution, state: { ...d.state, solutionUnlocked: true, revealed: d.state.status !== 'solved' || d.state.revealed } }));
  };
  const check = async () => {
    const results = await runTests(buildPayload(problem, problem.examples, codeRef.current));
    setRun({ mode: 'run', results, verdict: verdictOf(results, 'run') });
  };
  const submit = async () => {
    const body = { problemId: problem.id, code: codeRef.current, clientToken: crypto.randomUUID(), ...(contest ? { contestId: contest.id } : {}) };
    let created;
    for (let attempt = 0; ; attempt++) {
      try { created = (await api('/submissions', { method: 'POST', body })).submission; break; } catch (err) {
        if (err.status !== 0 || attempt >= 2) throw err;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
    flushDraft();
    setPending(created);
    const started = Date.now();
    let s = created;
    for (let i = 0; s.status === 'queued' || s.status === 'running'; i++) {
      if (Date.now() - started > SUBMIT_TIMEOUT_MS) throw new Error('Grading is taking unusually long — check Attempts in a minute.');
      await new Promise((r) => setTimeout(r, SUBMIT_POLL_MS[Math.min(i, SUBMIT_POLL_MS.length - 1)]));
      try { s = (await api(`/submissions/${created.id}`)).submission; setPending(s); } catch (err) { if (err.status && err.status !== 503) throw err; }
    }
    if (s.status === 'failed') throw new Error('We couldn’t grade this submission because of a server problem. Please submit again.');
    setRun({ mode: 'submit', results: s.results, verdict: s.verdict, pointsAwarded: s.pointsAwarded });
    submissionsList.reload();
    if (contest) contest.onSubmitted?.();
    else api(`/problems/${problem.id}`).then((fresh) => setData(fresh)).catch(() => {});
  };
  const execute = async (mode) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(mode);
    setPending(null);
    setDrawer(true);
    try { await (mode === 'submit' ? submit() : check()); } catch (err) { setRun({ mode, error: err.message }); } finally { busyRef.current = false; setBusy(null); setPending(null); }
  };
  const executeRef = useRef(execute);
  executeRef.current = execute;

  // ---- layout: drag the divider to resize the brief; the inspector opens on selection ----
  const startResize = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = briefW;
    let w = startW;
    setResizing(true);
    const move = (ev) => { w = Math.min(briefMax(), Math.max(BRIEF_MIN, startW + ev.clientX - startX)); setBriefW(w); };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setResizing(false);
      writePref(BRIEF_KEY, w);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const nudgeBrief = (delta) => setBriefW((w) => { const n = Math.min(briefMax(), Math.max(BRIEF_MIN, w + delta)); writePref(BRIEF_KEY, n); return n; });
  // Open → close it (and drop the selection that may be holding it open); closed → pin it open.
  const toggleInspector = () => {
    const open = !isBoard && (viewRef || inspPinned || Boolean(selection));
    if (open) { setInspPinned(false); writePref(INSPECTOR_KEY, false); setSelection(null); } else { setInspPinned(true); writePref(INSPECTOR_KEY, true); }
  };

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === 'Enter') { e.preventDefault(); if (!contest?.ended) executeRef.current('submit'); return; }
      if (mod && e.key === "'") { e.preventDefault(); executeRef.current('run'); return; }
      if (!typing && e.key === '[' && isBoard) { setBriefOpen((o) => !o); return; }
      if (typing || viewRef) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (isBoard) return;
      if (mod && e.key.toLowerCase() === 'd' && selection?.type === 'entity') { e.preventDefault(); const r = duplicateEntity(doc, selection.id); change(r.doc); setSelection({ type: 'entity', id: r.id }); return; }
      if (mod || e.altKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); }
      else if (e.key === 't' || e.key === 'T') addTable();
      else if ((e.key === 'c' || e.key === 'C') && selection && selection.type !== 'note' && selection.type !== 'link') addColumnTo(selection.type === 'column' ? selection.entity : selection.id);
      else if (e.key === 'n' || e.key === 'N') { const p = centre(); const r = addNote(doc, p.x + CARD_W + 40, p.y); change(r.doc); setSelection({ type: 'note', id: r.id }); }
      else if (e.key === 'f' || e.key === 'F') fit();
      else if (e.key === 'Escape') setSelection(null);
      else if (e.key === '[') setBriefOpen((o) => !o);
      else if (e.key === ']') toggleInspector();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const zoom = (f) => {
    const box = canvasBox.current?.getBoundingClientRect();
    const cx = box ? box.width / 2 : 400;
    const cy = box ? box.height / 2 : 300;
    const k = Math.min(2, Math.max(0.3, view.k * f));
    setView({ k, x: cx - ((cx - view.x) / view.k) * k, y: cy - ((cy - view.y) / view.k) * k });
  };

  const tabs = [
    ['brief', 'Brief'],
    ...(isBoard ? [] : [['data', 'Data', `${Object.keys(used).length}/${(spec.data || []).length}`]]),
    ...(isBoard ? [] : [['rules', format === 'nosql' ? 'Patterns' : 'Rules']]),
    ...(contest || !problem.hints.length ? [] : [['hints', 'Hints']]),
    ['attempts', 'Attempts', submissionsList.data?.submissions.length || null],
    ...(contest ? [] : [['solution', 'Solution']]),
  ];
  const type = TYPE_BY_ID[format];
  const readOnly = viewRef;
  const selectedEntity = selection && !readOnly && doc.entities?.find((e) => e.id === (selection.type === 'column' ? selection.entity : selection.id));
  const showInspector = !isBoard && (readOnly || inspPinned || Boolean(selection));
  const checkBtn = problem.examples.length > 0 && (
    <button type="button" className="mdw-check" disabled={Boolean(busy)} onClick={() => execute('run')} title={`Run the visible checks instantly (${MOD}')`}>
      <Icon name="play" size={13} />{busy === 'run' ? 'Checking…' : 'Check'}<kbd>{MOD}'</kbd>
    </button>
  );
  const submitBtn = (
    <button type="button" className="mdw-submit" disabled={Boolean(busy) || Boolean(contest?.ended)} onClick={() => execute('submit')} title={`Grade every check (${MOD}↵)`}>
      <Icon name="upload" size={13} />{contest?.ended ? 'Contest over' : busy === 'submit' ? 'Grading…' : 'Submit'}<kbd>{MOD}↵</kbd>
    </button>
  );

  return (
    <PlatformLayout title={`${problem.title} · ${contest ? contest.title : track.title}`} footer={false} nav={false}>
      <div
        className={`mdw is-focus${briefOpen ? '' : ' is-brief-closed'}${isBoard ? ' is-board' : ''}${showInspector ? ' has-inspector' : ''}${resizing ? ' is-resizing' : ''}`}
        style={{ '--brief-w': `${briefW}px` }}
      >
        {contest ? contest.bar : (
          <header className="mdw-bar">
            <a className="mdw-home" href={`/practice/${track.id}`} title={`Back to ${track.title}`}><BrandMark size={22} /></a>
            <nav className="mdw-crumbs" aria-label="Breadcrumb">
              <a href="/practice">Practice</a><span>/</span>
              <a href={`/practice/${track.id}`}>{track.title}</a><span>/</span>
              <b className="pf-ellipsis">{problem.title}</b>
            </nav>
            <span className="mdw-type"><i className={`mdw-type-dot is-${format}`} />{type?.name}</span>
            <span className="mdw-bar-right">
              <a className="mdw-howto" href={`/practice/data-modeling#how-${format}`} title="Watch how to answer this type">How to answer</a>
              <span className="mdw-pager">
                {problem.prev ? <a className="mdw-nav" href={`/practice/${problem.track}/${problem.prev}`} title="Previous case" aria-label="Previous case">‹</a> : <span className="mdw-nav is-off">‹</span>}
                <span>{problem.position} / {problem.total}</span>
                {problem.next ? <a className="mdw-nav" href={`/practice/${problem.track}/${problem.next}`} title="Next case" aria-label="Next case">›</a> : <span className="mdw-nav is-off">›</span>}
              </span>
              <span className="mdw-bar-sep" aria-hidden="true" />
              {checkBtn}
              {submitBtn}
            </span>
          </header>
        )}

        <div className="mdw-main">
          <aside className="mdw-brief" aria-label="Case brief">
            <nav className="mdw-tabs" role="tablist">
              {tabs.map(([id, label, count]) => (
                <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => { setTab(id); setBriefOpen(true); }}>
                  {label}{count ? <i>{count}</i> : null}
                </button>
              ))}
              <button type="button" className="mdw-collapse" title="Hide the brief ([)" aria-label="Hide the brief" onClick={() => setBriefOpen(false)}>‹</button>
            </nav>
            <div className="mdw-brief-body">
              {tab === 'brief' && <BriefTab problem={problem} state={state} contest={contest} format={format} />}
              {tab === 'data' && <DataTab spec={spec} used={used} format={format} onStartDrag={startDataDrag} onAdd={(d) => selectedEntity && addColumnTo(selectedEntity.id, d)} canAdd={Boolean(selectedEntity)} />}
              {tab === 'rules' && <RulesTab spec={spec} format={format} />}
              {tab === 'hints' && <HintsTab hints={problem.hints} />}
              {tab === 'attempts' && <AttemptsTab list={submissionsList} onLoad={replaceAnswer} />}
              {tab === 'solution' && <SolutionTab solution={solution} onReveal={reveal} viewing={viewRef} onView={() => setViewRef((v) => !v)} onUse={() => replaceAnswer(solution.solution)} />}
            </div>
          </aside>
          {briefOpen ? (
            <div
              className="mdw-gutter" role="separator" aria-orientation="vertical" aria-label="Resize the brief" tabIndex={0}
              aria-valuenow={briefW} aria-valuemin={BRIEF_MIN} aria-valuemax={briefMax()}
              onPointerDown={startResize} onDoubleClick={() => { setBriefW(BRIEF_DEFAULT); writePref(BRIEF_KEY, BRIEF_DEFAULT); }}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft') nudgeBrief(-32); else if (e.key === 'ArrowRight') nudgeBrief(32); }}
              title="Drag to resize · double-click to reset"
            />
          ) : <button type="button" className="mdw-reopen" onClick={() => setBriefOpen(true)} title="Show the brief ([)">Brief ›</button>}

          <section className="mdw-stage">
            <div className="mdw-toolbar">
              {!isBoard && !readOnly && (
                <span className="mdw-tool-group">
                  <span className="mdw-add-wrap">
                    <button type="button" className="mdw-tool is-primary" onClick={() => (format === 'warehouse' ? setAddMenu((o) => !o) : addTable())} title="Add a table (T)">
                      + {format === 'nosql' && spec.engine === 'mongodb' ? 'Collection' : 'Table'}{format === 'warehouse' ? ' ▾' : ''}
                    </button>
                    {addMenu && (
                      <span className="mdw-menu" onMouseLeave={() => setAddMenu(false)}>
                        <button type="button" onClick={() => addTable('fact')}>Fact table</button>
                        <button type="button" onClick={() => addTable('dim')}>Dimension</button>
                        <button type="button" onClick={() => addTable('scd2')}>Dimension · SCD type 2</button>
                      </span>
                    )}
                  </span>
                  <button type="button" className="mdw-tool" disabled={!selectedEntity} onClick={() => selectedEntity && addColumnTo(selectedEntity.id)} title="Add a column to the selected table (C)">+ Column</button>
                  <button type="button" className="mdw-tool" onClick={() => { const p = centre(); const r = addNote(doc, p.x + CARD_W + 40, p.y); change(r.doc); setSelection({ type: 'note', id: r.id }); }} title="Add a note (N)">+ Note</button>
                </span>
              )}
              {!readOnly && (
                <span className="mdw-tool-group">
                  <button type="button" className="mdw-tool is-icon" disabled={!history.canUndo} onClick={undo} title={`Undo (${MOD}Z)`}>↶</button>
                  <button type="button" className="mdw-tool is-icon" disabled={!history.canRedo} onClick={redo} title={`Redo (⇧${MOD}Z)`}>↷</button>
                </span>
              )}
              {!isBoard && (
                <span className="mdw-tool-group">
                  {!readOnly && <button type="button" className="mdw-tool" onClick={() => { const next = autoLayout(doc); change(next); requestAnimationFrame(() => fit(next)); }} title="Arrange tables in a grid">Tidy</button>}
                  <button type="button" className="mdw-tool is-icon" onClick={() => zoom(1 / 1.2)} title="Zoom out">−</button>
                  <span className="mdw-zoom">{Math.round(view.k * 100)}%</span>
                  <button type="button" className="mdw-tool is-icon" onClick={() => zoom(1.2)} title="Zoom in">+</button>
                  <button type="button" className="mdw-tool" onClick={() => fit()} title="Fit everything (F)">Fit</button>
                  <button type="button" className={`mdw-tool${sqlOpen ? ' is-on' : ''}`} onClick={() => setSqlOpen((o) => !o)} title="See your model as DDL">{format === 'nosql' ? 'Keys' : 'SQL'}</button>
                </span>
              )}
              <span className="mdw-toolbar-right">
                {!readOnly && (confirmReset ? (
                  <span className="mdw-confirm">Clear your model?
                    <button type="button" className="pf-text-btn" onClick={() => { clearDraft(draftKey); replaceAnswer(problem.starter); setConfirmReset(false); }}>Clear</button>
                    <button type="button" className="pf-text-btn" style={{ color: 'var(--muted)' }} onClick={() => setConfirmReset(false)}>Cancel</button>
                  </span>
                ) : (
                  <button type="button" className="mdw-tool is-icon is-ghost" onClick={() => setConfirmReset(true)} title="Reset: clear your model and start over" aria-label="Reset">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
                  </button>
                ))}
                {!isBoard && (
                  <button type="button" className={`mdw-tool is-icon${showInspector ? ' is-on' : ''}`} onClick={toggleInspector} title="Show or hide the inspector (])" aria-label="Inspector" aria-pressed={showInspector}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></svg>
                  </button>
                )}
                {contest && checkBtn}
                {contest && submitBtn}
              </span>
            </div>

            {viewRef && <div className="mdw-ref-banner">Viewing the reference answer (read-only). <button type="button" className="pf-text-btn" onClick={() => setViewRef(false)}>Back to my model</button></div>}

            <div className="mdw-canvas" ref={canvasBox}>
              {isBoard ? (
                <Board spec={spec} value={shown} readOnly={readOnly} onChange={(v) => change(v, null)} />
              ) : (
                <SchemaCanvas
                  doc={shown}
                  format={format}
                  dataLabel={dataLabel}
                  selection={readOnly ? null : selection}
                  onSelect={readOnly ? () => {} : setSelection}
                  readOnly={readOnly}
                  view={view}
                  setView={setView}
                  dropData={dropData?.started ? dropData : null}
                  onMoveEntity={(id, x, y) => change(updateEntity(doc, id, { x, y }))}
                  onMoveNote={(id, x, y) => change(updateNote(doc, id, { x, y }))}
                  onNoteText={(id, text) => change(updateNote(doc, id, { text }), `note:${id}`)}
                  onLinkColumn={onLinkColumn}
                  onLinkTables={onLinkTables}
                  onAddAt={(x, y) => addTable(undefined, { x, y })}
                />
              )}
              {sqlOpen && !isBoard && (
                <div className="mdw-sql">
                  <div className="mdw-sql-head"><b>{format === 'nosql' ? 'Key design' : 'DDL'}</b><span className="mdw-faint">generated from the canvas</span>
                    <button type="button" className="pf-text-btn" onClick={() => navigator.clipboard?.writeText(toSQL(shown, format)).then(() => toast('Copied.'))}>Copy</button>
                    <button type="button" className="mdw-x" onClick={() => setSqlOpen(false)} aria-label="Close">×</button>
                  </div>
                  <pre>{toSQL(shown, format) || '-- add a table to see its DDL'}</pre>
                </div>
              )}
              {flash && <div className="mdw-flash" role="status">{flash}</div>}
            </div>
            {(drawer && (busy || run)) && (
              <div className={`mdw-results${run && !busy ? ` is-${tone(run.verdict || '')}` : ''}`} role="region" aria-label="Results">
                <Results run={run} busy={busy} pending={pending} onClose={() => setDrawer(false)} />
              </div>
            )}
            {!drawer && run && !busy && (
              <button type="button" className={`mdw-results-pill is-${tone(run.verdict || '')}`} onClick={() => setDrawer(true)}>
                <b>{run.verdict || 'Error'}</b>{run.results ? <span>{run.results.filter((r) => r.status === 'passed').length} / {run.results.length} checks</span> : null}<em>Show results</em>
              </button>
            )}
          </section>

          {showInspector && (
            <aside className="mdw-inspector" aria-label="Inspector">
              <button type="button" className="mdw-inspector-close" onClick={() => { setInspPinned(false); writePref(INSPECTOR_KEY, false); setSelection(null); }} title="Close the inspector (])" aria-label="Close the inspector">×</button>
              {readOnly ? (
                <div className="mdi-overview"><h4>Reference answer</h4><p className="mdi-note">Click “Back to my model” to keep editing. Use “Replace my model with it” in the Solution tab to load it.</p></div>
              ) : (
                <Inspector doc={doc} format={format} spec={spec} selection={selection} change={change} select={setSelection} used={used} />
              )}
            </aside>
          )}
        </div>

        {dropData?.started && (
          <div className="mdw-ghost" style={{ left: dropData.x + 12, top: dropData.y + 8 }}>
            {dropData.d.label}
            <small>{dropData.over ? `→ add to ${doc.entities.find((e) => e.id === dropData.over)?.name}` : 'drop on a table, or on the canvas for a new one'}</small>
          </div>
        )}
      </div>
    </PlatformLayout>
  );
}
