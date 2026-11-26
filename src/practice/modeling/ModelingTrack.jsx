// ---------------------------------------------------------------------------
// /practice/data-modeling — the Data Modeling track page. Unlike the coding
// tracks (a filterable list of problems), modeling cases are long, end-to-end
// design briefs answered in one of four ways, so the page leads with those
// four answer types, each with a short screen recording of how to submit,
// then lists the cases grouped by type.
// ---------------------------------------------------------------------------
import { useEffect, useMemo, useState } from 'react';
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

  // Where to go next: a case you started, else the easiest one you haven't solved.
  const rank = { Easy: 0, Medium: 1, Hard: 2, Extreme: 3 };
  const nextCase = problems.find((p) => p.status === 'attempted')
    || [...problems].filter((p) => p.status !== 'solved').sort((x, y) => (rank[x.difficulty] ?? 9) - (rank[y.difficulty] ?? 9))[0];
  const showHow = (id) => {
    setActive(id);
    requestAnimationFrame(() => document.getElementById('how')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  // Deep links (#how-schema from the studio) land on the guide, on that type.
  useEffect(() => {
    const go = () => {
      const id = window.location.hash.replace('#how-', '');
      if (!ANSWER_TYPES.some((t) => t.id === id)) return;
      setActive(id);
      requestAnimationFrame(() => document.getElementById('how')?.scrollIntoView({ block: 'start' }));
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [list.data]);

  return (
    <>
      <header className="pf-wrap mdt-hero">
        <nav className="pf-crumbs" aria-label="Breadcrumb"><a href="/practice">Practice</a><span>/</span><span>{track.title}</span></nav>
        <div className="mdt-hero-row">
          <div>
            <h1>Design the database.<br /><span className="pf-tone">The grader proves it.</span></h1>
            <p>Real briefs: a business, its data, the rules that must hold and the queries it must serve. You build the model on a canvas, and every check is computed from your design, so any correct design passes.</p>
            <div className="mdt-stats">
              <span><b>{problems.length}</b> cases</span>
              <span><b>{solved}</b> solved</span>
              <span><b>4</b> answer types</span>
              <span>20–60 min each</span>
            </div>
          </div>
          {nextCase && (
            <a className="mdt-next" href={`/practice/${track.id}/${nextCase.id}`}>
              <span className="mdt-next-label">{nextCase.status === 'attempted' ? 'Continue where you left off' : 'Start here'}</span>
              <b>{nextCase.title}</b>
              <span className="mdt-next-meta"><i className={`mdw-type-dot is-${typeOf(nextCase)}`} />{ANSWER_TYPES.find((t) => t.id === typeOf(nextCase))?.name} · <Difficulty level={nextCase.difficulty} /> · {nextCase.points} pts</span>
              <span className="mdt-next-go">{nextCase.status === 'attempted' ? 'Continue' : 'Open case'} →</span>
            </a>
          )}
        </div>
      </header>
      <PracticeTabs active={track.id} />

      <div className="pf-wrap">
        <section className="mdt-section" id="cases">
          <div className="mdt-cases-head">
            <h2>Cases</h2>
            <div className="mdt-filter" role="tablist" aria-label="Answer type">
              <button role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'is-on' : ''} onClick={() => setFilter('all')}>All <i>{problems.length}</i></button>
              {ANSWER_TYPES.map((t) => (
                <button key={t.id} role="tab" aria-selected={filter === t.id} className={filter === t.id ? 'is-on' : ''} onClick={() => setFilter(t.id)}>
                  <span className={`mdw-type-dot is-${t.id}`} />{t.name} <i>{count(t.id)}</i>
                </button>
              ))}
            </div>
          </div>
          {list.loading && <div className="pf-loading"><span className="pf-spinner" /> Loading cases…</div>}
          {shownTypes.map((t) => {
            const cases = problems.filter((p) => typeOf(p) === t.id);
            if (!cases.length) return null;
            return (
              <div key={t.id} className="mdt-group">
                <div className="mdt-group-head">
                  <h3><span className={`mdw-type-dot is-${t.id}`} />{t.name}</h3>
                  <span>{t.tagline.toLowerCase()} · {cases.filter((p) => p.status === 'solved').length}/{cases.length} solved</span>
                  <button type="button" className="mdt-how-link" onClick={() => showHow(t.id)}>How to answer</button>
                </div>
                {cases.map((p) => (
                  <a key={p.id} className="mdt-case" href={`/practice/${track.id}/${p.id}`}>
                    <StatusIcon status={p.status} />
                    <div style={{ minWidth: 0 }}>
                      <div className="mdt-case-title">{p.title}{p.original && <span className="mdt-original">DataDrill Original</span>}</div>
                      <div className="mdt-case-sum">{p.summary}</div>
                      <div className="mdt-case-topics">{p.topics.join(' · ')}{p.domains?.length ? ` · ${p.domains.join(' · ')}` : ''}</div>
                    </div>
                    <div className="mdt-case-meta"><Difficulty level={p.difficulty} /><span className="pf-meta">{p.points} pts</span></div>
                    <span className="mdt-case-go">{p.status === 'solved' ? 'Review' : p.status === 'attempted' ? 'Continue' : 'Start'} →</span>
                  </a>
                ))}
              </div>
            );
          })}
        </section>

        <section className="mdt-section" id="how" style={{ borderBottom: 0 }}>
          <h2>How to answer</h2>
          <p>Each case uses one of four answer types. Pick one to watch a short recording of how it’s built and submitted.</p>
          <div className="mdt-types" role="tablist">
            {ANSWER_TYPES.map((t, i) => (
              <button key={t.id} id={`how-${t.id}`} role="tab" aria-selected={active === t.id} className={`mdt-type${active === t.id ? ' is-active' : ''}`} onClick={() => setActive(t.id)}>
                <span className="mdt-type-no">0{i + 1}</span>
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
              <ol>{type.steps.map((st) => <li key={st}>{st}</li>)}</ol>
              <p className="mdw-faint"><b>Check</b> runs the visible checks instantly in your browser. <b>Submit</b> grades every check, including hidden ones, and awards points.</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
