// ---------------------------------------------------------------------------
// /practice/data-modeling — the Data Modeling track page. Unlike the coding
// tracks (a filterable list of problems), modeling cases are long, end-to-end
// design briefs answered in one of four ways, so the page leads with those
// four answer types, each with a short screen recording of how to submit,
// then lists the cases grouped by type.
// ---------------------------------------------------------------------------
import { useMemo, useState } from 'react';
import { useApi } from '../../lib/useApi.js';
import { PracticeTabs, Difficulty, StatusIcon } from '../ui.jsx';
import { ANSWER_TYPES, TYPE_BY_PATTERN } from './types.js';
import './modeling.css';

function Video({ type }) {
  const [missing, setMissing] = useState(false);
  return (
    <div className="mdt-video">
      {missing
        ? <div className="mdt-video-missing">Recording coming soon</div>
        : (
          <video key={type.video} src={type.video} poster={type.poster} autoPlay muted loop playsInline controls preload="metadata"
            aria-label={`Screen recording: answering a ${type.name.toLowerCase()} case`} onError={() => setMissing(true)} />
        )}
    </div>
  );
}

export default function ModelingTrack({ track }) {
  const list = useApi(`/problems?track=${track.id}`);
  const problems = useMemo(() => list.data?.problems || [], [list.data]);
  const typeOf = (p) => (p.patterns || []).map((x) => TYPE_BY_PATTERN[x]).find(Boolean)?.id || 'schema';
  const hash = typeof window !== 'undefined' ? window.location.hash.replace('#how-', '') : '';
  const [active, setActive] = useState(ANSWER_TYPES.some((t) => t.id === hash) ? hash : 'schema');
  const [filter, setFilter] = useState('all');
  const type = ANSWER_TYPES.find((t) => t.id === active);
  const solved = problems.filter((p) => p.status === 'solved').length;
  const count = (id) => problems.filter((p) => typeOf(p) === id).length;
  const shownTypes = filter === 'all' ? ANSWER_TYPES : ANSWER_TYPES.filter((t) => t.id === filter);

  return (
    <>
      <header className="pf-wrap mdt-hero">
        <nav className="pf-crumbs" aria-label="Breadcrumb"><a href="/practice">Practice</a><span>/</span><span>{track.title}</span></nav>
        <div className="mdt-eyebrow">[{String(problems.length).padStart(2, '0')}] design cases · relational · warehouse · nosql · internals</div>
        <h1>Design the database. The grader proves it.</h1>
        <p>Every case is a real brief — a business, its data, the rules that must hold and the queries it must serve. You build the model on your own canvas: every table, column, key, constraint and index is your call. Grading is computed from your design (normal forms, fan-out, access patterns, precedence graphs), so any correct design passes.</p>
        <div className="mdt-stats">
          <span><b>{problems.length}</b> cases</span>
          <span><b>{solved}</b> solved</span>
          <span><b>4</b> answer types</span>
          <span><b>{track.topics.length}</b> topics</span>
        </div>
      </header>
      <PracticeTabs active={track.id} />

      <div className="pf-wrap">
        <section className="mdt-section" id="how">
          <h2>Four ways to answer</h2>
          <p>Each case uses one of these. Pick one to watch how it’s submitted.</p>
          <div className="mdt-types" role="tablist">
            {ANSWER_TYPES.map((t, i) => (
              <button key={t.id} id={`how-${t.id}`} role="tab" aria-selected={active === t.id} className={`mdt-type${active === t.id ? ' is-active' : ''}`} onClick={() => setActive(t.id)}>
                <span className="mdt-type-no">[0{i + 1}]</span>
                <b><i className={`mdw-type-dot is-${t.id}`} />{t.name}</b>
                <span>{t.tagline}</span>
                <em>{count(t.id)} case{count(t.id) === 1 ? '' : 's'}</em>
              </button>
            ))}
          </div>
          <div className="mdt-demo">
            <Video type={type} />
            <div className="mdt-steps">
              <h3>How to submit a {type.name.toLowerCase()}</h3>
              <ol>{type.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              <p className="mdw-faint"><b>Check</b> runs the visible checks instantly in your browser. <b>Submit</b> grades every check, including hidden ones, and awards points.</p>
            </div>
          </div>
        </section>

        <section className="mdt-section" style={{ borderBottom: 0 }}>
          <h2>Cases</h2>
          <p>Long-form briefs, end to end. Expect to spend 20–60 minutes on each.</p>
          <div className="mdt-filter">
            <button className={filter === 'all' ? 'is-on' : ''} onClick={() => setFilter('all')}>All types</button>
            {ANSWER_TYPES.map((t) => <button key={t.id} className={filter === t.id ? 'is-on' : ''} onClick={() => setFilter(t.id)}>{t.name}</button>)}
          </div>
          {list.loading && <div className="pf-loading"><span className="pf-spinner" /> Loading cases…</div>}
          {shownTypes.map((t) => {
            const cases = problems.filter((p) => typeOf(p) === t.id);
            if (!cases.length) return null;
            return (
              <div key={t.id} className="mdt-group">
                <div className="mdt-group-head">
                  <h3>{t.name}</h3>
                  <span>{cases.filter((p) => p.status === 'solved').length}/{cases.length} solved</span>
                  <a href={`#how-${t.id}`} onClick={() => setActive(t.id)}>How to answer</a>
                </div>
                {cases.map((p) => (
                  <a key={p.id} className="mdt-case" href={`/practice/${track.id}/${p.id}`}>
                    <StatusIcon status={p.status} />
                    <div style={{ minWidth: 0 }}>
                      <div className="mdt-case-title">{p.title}{p.original && <span className="mdt-original">◆ DataDrill Original</span>}</div>
                      <div className="mdt-case-sum">{p.summary}</div>
                      <div className="mdt-case-topics">{p.topics.join(' · ')}{p.domains?.length ? ` · ${p.domains.join(' · ')}` : ''}</div>
                    </div>
                    <div className="mdt-case-meta"><Difficulty level={p.difficulty} /> <span className="pf-meta">· {p.points} pts</span></div>
                    <span className="mdt-case-go">{p.status === 'solved' ? 'Review →' : p.status === 'attempted' ? 'Continue →' : 'Start →'}</span>
                  </a>
                ))}
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}
