import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { AboveProps, AboveState } from "../../design";
import { chain, contains, find, index, kinds, omit, path, trace, type Kind, type Point, type Way } from "./atlas";
import { Icon } from "./Icon";
import { Flag, Inclusion, Rows, type Actions } from "./Rows";
import { kind, state, w } from "./words";
import "./astra.css";

type Page = { mode: "map" | "review" | "links" | "search" | "picked" | "effects" | "spoken"; id?: string };
const home: Page = { mode: "map" };

function Crumbs({ p, a }: { p: Point; a: Actions }) {
  return <div className="as-path">{path(p).map(q =>
    <button key={q.id} title={q.name} onClick={e => a.open(q, e.shiftKey)}><bdi>{w.name(q)}</bdi><Icon name="next" size={13} /></button>
  )}</div>;
}

function Entry({ p, a, proposal = false, go }: { p: Point; a: Actions; proposal?: boolean; go?: (id: string) => void }) {
  return <div className="as-entry" data-out={proposal && a.excluded.has(p.id) || undefined} data-tone={p.change?.how}>
    <button className="as-result" onClick={e => a.open(p, e.shiftKey)}>
      <span><Flag p={p} a={a} />{p.change && <Icon name={p.change.how} />}<strong><bdi>{w.name(p)}</bdi></strong></span>
      <small>{path(p).slice(1,-1).map(q => q.name).join(" › ") || state[p.state]}</small>
    </button>
    <div><bdi>{proposal ? p.change?.why : p.text}</bdi></div>
    {go && p.change?.how !== "new" && <button className="as-jump" onClick={() => go(p.id)}>{w.go}<Icon name="changes" /></button>}
    {proposal && <Inclusion p={p} a={a} />}
  </div>;
}

function ImpactKey({ hits, filter, setFilter }: { hits: Point[]; filter?: Kind; setFilter: (k?: Kind) => void }) {
  return <div className="as-key">
    <button aria-pressed={!filter} onClick={() => setFilter()}>{w.overview}</button>
    {kinds.map(k => {
      const n = hits.filter(p => p.change!.how === k).length;
      return n ? <button data-tone={k} key={k} aria-pressed={filter === k} onClick={() => setFilter(filter === k ? undefined : k)}>
        <Icon name={k} size={15} /><bdi dir="ltr">{w.effects(k, n)}</bdi>
      </button> : null;
    })}
  </div>;
}

function Effects({ list, a, filter }: { list: Point[]; a: Actions; filter?: Kind }) {
  return <>{kinds.map(k => {
    const group = list.filter(p => p.change!.how === k);
    if (!group.length || (filter && filter !== k)) return null;
    return <section key={k}>
      <h3 data-tone={k}><Icon name={k} /><bdi dir="ltr">{w.effects(k,group.length)}</bdi></h3>
      {group.map(p => <Entry key={p.id} p={p} a={a} proposal />)}
    </section>;
  })}</>;
}

function Composer({ placeholder, send }: { placeholder: string; send: (text: string) => void }) {
  // Typing should not redraw even the smallest branch.
  const [text, setText] = useState("");
  return <form className="as-compose" onSubmit={e => {
    e.preventDefault();
    if (text.trim()) { send(text.trim()); setText(""); }
  }}>
    <textarea rows={1} aria-label={w.say} placeholder={placeholder} value={text} dir="auto"
      onChange={e => setText(e.target.value)}
      onKeyDown={e => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
      }} />
    <button type="submit" disabled={!text.trim()} aria-label={w.send}><Icon name="send" /></button>
  </form>;
}

export function Above(props: AboveProps) {
  return <View key={props.design.id} {...props} />;
}

function View({ design, impact, at, spoken, onGo, onTake, onLeave, onSay, onClose }: AboveProps) {
  const atlas = useMemo(() => index(design, impact), [design, impact]);
  const { root, order, touched, byId } = atlas;
  const [history, setHistory] = useState<Page[]>([]);
  const [original, setOriginal] = useState(false);
  const [filter, setFilter] = useState<Kind>();
  const [status, setStatus] = useState<AboveState>();
  const [cursors, setCursors] = useState(new Map<string, string>());
  const [query, setQuery] = useState("");
  const [way, setWay] = useState<Way>("supports");
  const [branch, setBranch] = useState(true);
  const [picked, setPicked] = useState(new Set<string>());
  const [select, setSelect] = useState(false);
  const [excluded, setExcluded] = useState(new Set<string>());
  const [proposal, setProposal] = useState(impact?.id);
  if (proposal !== impact?.id) {
    setProposal(impact?.id);
    setOriginal(false);
    setStatus(undefined);
    setCursors(new Map());
    setExcluded(new Set());
    setFilter(undefined);
    setHistory([]);
    setSelect(false);
    setPicked(new Set());
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const talk = () => dialog.current?.querySelector<HTMLTextAreaElement>(".as-compose textarea")?.focus();
  const page = history.at(-1) ?? home;
  const focus = (page.id && byId.get(page.id)) || root;
  const isHome = page.mode === "map" && focus === root;
  const review = page.mode === "review" && !!impact;
  const effects = page.mode === "effects";
  const additions = focus.change?.how === "new" ? touched.filter(p => p.parent === focus) : [];
  const local = focus === root || focus.change?.how === "new" ? [] : touched.filter(q => contains(focus,q));
  const atPoint = byId.get(at) ?? root;
  const links = useMemo(() => page.mode === "links" ? trace(atlas,focus,way,branch) : undefined, [atlas, focus, page.mode, branch, way]);
  const results = useMemo(() => page.mode === "search" && query.trim() ? find(atlas,query) : [], [atlas,page.mode,query]);
  const [limit, setLimit] = useState(60);

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    stage.current?.focus();
    return () => el.close();
  }, []);
  const positions = useRef(new WeakMap<Page, { scroll: number; button: number }>());
  useLayoutEffect(() => {
    const saved = positions.current.get(page);
    const list = stage.current?.querySelector<HTMLElement>(".as-scroll");
    if (list && saved) {
      list.scrollTop = saved.scroll;
      const button = list.querySelectorAll("button")[saved.button];
      positions.current.delete(page);
      if (button) { button.focus({ preventScroll: true }); return; }
    }
    if (page.mode === "search") search.current?.focus();
    else stage.current?.focus({ preventScroll: true });
  }, [page]);
  const push = (p: Page) => {
    const list = stage.current?.querySelector<HTMLElement>(".as-scroll");
    if (list) positions.current.set(page, {
      scroll: list.scrollTop,
      button: Array.from(list.querySelectorAll("button")).findIndex(el => el === document.activeElement),
    });
    setHistory(h => [...h,p]);
  };
  const back = () => setHistory(h => h.slice(0,-1));
  const pick = (p: Point) => {
    const next = new Set(picked);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setPicked(next);
    if (!next.size && page.mode === "picked") back();
  };
  const open = (p: Point, force = false) => {
    if (force || select || page.mode === "picked") return pick(p);
    if (p === root) setHistory([]);
    else if (p === focus && page.mode === "map") return;
    else push({ mode: "map", id: p.id });
  };
  const clear = () => { setSelect(false); setPicked(new Set()); if (page.mode === "picked") back(); };
  const inspect = (p: Point) => {
    setSelect(false);
    push({ mode: "effects", id: p.id });
  };
  const a: Actions = {
    inspect,
    at, spoken, picked, select: select || page.mode === "picked", excluded, open,
    toggle: p => setExcluded(omit(atlas,excluded,p)),
    sweep: places => setPicked(new Set([...picked, ...places.map(p => p.id)])),
  };
  const findPlace = () => {
    if (page.mode !== "search") { setQuery(""); push({ mode: "search" }); }
    else search.current?.select();
  };
  const escape = () => {
    if (select) setSelect(false);
    else if (history.length) back();
    else if (original) setOriginal(false);
    else if (status) setStatus(undefined);
    else if (filter) setFilter(undefined);
    else if (picked.size) clear();
    else onClose();
  };
  function keys(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (e.target instanceof HTMLTextAreaElement) stage.current?.focus();
      else escape();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); findPlace(); return; }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === "/") { e.preventDefault(); talk(); return; }
    if (e.key.toLowerCase() === "f" && !e.altKey) { e.preventDefault(); findPlace(); return; }
    if (!(e.target instanceof HTMLElement)) return;
    const target = e.target;
    const rows = [...dialog.current!.querySelectorAll<HTMLElement>(".as-row,.as-entry")];
    const row = target.closest<HTMLElement>(".as-row,.as-entry");
    if (e.key === " " && target.matches(".as-area,.as-label,.as-reason,.as-result")) {
      e.preventDefault();
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
      return;
    }
    if (!e.key.startsWith("Arrow") || !rows.length || (!row && target !== stage.current)) return;
    e.preventDefault();
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    const step = (vertical ? e.key === "ArrowDown" : e.key === (target.matches(":dir(rtl)") ? "ArrowLeft" : "ArrowRight")) ? 1 : -1;
    const buttons = (el: HTMLElement) => [...el.querySelectorAll("button")].filter(button => button.offsetWidth);
    const i = row ? buttons(row).indexOf(target as HTMLButtonElement) : 0;
    const folded = row?.closest(".as-rows[data-fold]");
    const columns = folded ? getComputedStyle(folded).gridTemplateColumns.split(" ").length : 1;
    const dest = row && (vertical || folded) ? rows[rows.indexOf(row)+step*(vertical ? columns : 1)] : (row ?? rows[0]);
    if (dest) {
      const list = buttons(dest);
      list[Math.max(0, Math.min(list.length-1, i + (!vertical && row ? step : 0)))]?.focus();
    }
  }
  const affected = new Set(touched.filter(p => p.area !== root.id).map(p => p.area)).size;
  const counts = (s: Point["state"]) => order.filter(p => p.state === s).length;
  const selected = [...picked].flatMap(id => byId.get(id) ?? []);
  const speaking = spoken.flatMap(id => byId.get(id) ?? []);
  const goLinks = () => {
    const area = focus.children.length > 0;
    setBranch(area);
    setWay(trace(atlas, focus, "supports", area).size ? "supports" : "rests");
    push({ mode: "links", id: focus.id });
  };
  const goReview = () => { setFilter(undefined); setSelect(false); push({ mode: "review" }); };
  const speakingNow = speaking.length > 0 && (!!impact?.ask || !!picked.size);
  const context = selected.length ? selected : focus !== root ? [focus] : [];
  const submit = (text: string) => {
    onSay(text, context.map(p => p.id));
    clear();
  };
  return <dialog className="astra" ref={dialog} aria-label={w.above} onCancel={e => { e.preventDefault(); escape(); }} onKeyDown={keys}>
    <span id="as-navigation" className="as-sr">{w.navigate}</span>
    <div className="as-stage" aria-describedby="as-navigation" data-impact={impact && isHome && !original || undefined} tabIndex={-1} ref={stage}>
      <header className="as-header">
        <button className="as-back" title={isHome ? w.close : w.back} aria-label={isHome ? w.close : w.back} onClick={isHome ? onClose : back}><Icon name="back" size={20} /></button>
        <button className="as-title" onClick={() => { setHistory([]); setStatus(undefined); setFilter(undefined); setOriginal(false); }}>{w.above}</button>
        <span className="as-slash">/</span>
        {page.mode === "search" ? <input className="as-search" aria-label={w.find} placeholder={w.search} ref={search} value={query}
          onChange={e => { setQuery(e.target.value); setLimit(60); }}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && results[0]) open(results[0], e.shiftKey);
            if (e.key === "ArrowDown") dialog.current?.querySelector<HTMLButtonElement>(".as-result")?.focus();
          }} />
          : isHome ? <button className="as-location" title={w.here} onClick={() => atPoint === root ? onGo(at) : open(atPoint)}>
            <Icon name="here" /><bdi>{w.name(atPoint)}</bdi></button>
          : page.mode === "map" || links || effects ? <Crumbs p={focus} a={a} /> :
            <strong>{review ? w.impact : page.mode === "spoken" ? w.spoken : w.selected}</strong>}
        {speakingNow && isHome && <button className="as-speaking" title={w.spoken} onClick={() => push({ mode: "spoken" })}>
          <Icon name="speaking" /><bdi>{speaking[0]!.name}</bdi>
          {speaking.length > 1 && <small dir="ltr">{w.plus(speaking.length-1)}</small>}
        </button>}
        <div className="as-tools">
          {impact && !isHome && !review && <button onClick={goReview}>{w.review}</button>}
          <button aria-pressed={select} onClick={() => setSelect(!select)}><Icon name="select" />{select ? w.done : w.select}</button>
          {page.mode === "search" ? <button onClick={back}>{w.closeSearch}</button> :
            <button onClick={findPlace}><Icon name="search" />{w.find}<kbd>F</kbd></button>}
        </div>
      </header>
      {impact && (isHome || review) && <div className="as-impact" aria-live="polite">
        <button className="as-said" title={impact.said} onClick={review ? back : goReview}>
          <bdi>{impact.said}</bdi><Icon name="next" size={18} />
        </button>
        <div className="as-summary"><strong dir="ltr"><Icon name="map" /> {w.changed(impact.hits.length,order.length,affected,root.children.length)}</strong>
          {original && isHome ? <span>{w.all}</span> : <ImpactKey hits={touched} filter={filter} setFilter={setFilter} />}
          {review && <span className="as-included" dir="ltr"><Icon name="checked" /> {w.included(touched.length-excluded.size)}</span>}
          {!!excluded.size && <span dir="ltr">{w.left(excluded.size)}</span>}
          {isHome && <button className="as-original" aria-pressed={original} onClick={() => setOriginal(!original)}>{original ? w.resume : w.original}</button>}
        </div>
      </div>}
      {isHome && !impact && <div className="as-summary as-states">
        <strong dir="ltr"><Icon name="map" /> {w.places(order.length)}</strong>
        <span dir="ltr">{w.areas(root.children.length)}</span>
        <div className="as-key">
        <button aria-pressed={!status} onClick={() => setStatus(undefined)}>{w.all}</button>
        {(["kept","draft","open","empty"] as const).map(s => counts(s) ? <button data-state={s} key={s} aria-pressed={status === s} onClick={() => setStatus(s === status ? undefined : s)}>
            <bdi dir="ltr">{state[s]} {counts(s)}</bdi>
          </button> : null)}
        </div>
      </div>}
      {!isHome && (page.mode === "map" || links || effects) && <div className="as-focus">
        <div>
          <h2><bdi>{w.name(focus)}</bdi><small>{state[focus.state]}</small></h2>
          <p><bdi>{focus.text || w.noText}</bdi></p>
          {focus.change && !effects && <div className="as-here" data-tone={focus.change.how}>
            <Icon name={focus.change.how} /><strong>{kind[focus.change.how]}</strong>
            {focus.change.how !== "new" && <bdi>{focus.change.why}</bdi>}
            <Inclusion p={focus} a={a} />
          </div>}
        </div>
        <div className="as-tools">
          {local.length > 0 && (local.length > 1 || !focus.change) &&
            <button aria-pressed={effects} onClick={() => effects ? back() : inspect(focus)}><bdi dir="ltr">{w.areaHits(local.length)}</bdi></button>}
          <button onClick={() => pick(focus)} aria-pressed={picked.has(focus.id)}><Icon name="select" />{picked.has(focus.id) ? w.selected : w.addSelection}</button>
          {focus.change?.how !== "new" && <>
            <button aria-pressed={!!links} onClick={links ? back : goLinks}><Icon name="links" />{w.links}</button>
            <button className="as-primary" onClick={() => onGo(focus.id)}>{w.go}<Icon name="changes" /></button>
          </>}
        </div>
      </div>}
      <main key={history.length + "/" + page.mode} className="as-main">
        {page.mode === "map" && (focus.children.length ?
          <Rows root={focus} a={a} atlas={atlas} impact={!!impact && isHome && !original} filter={filter} status={isHome ? status : undefined}
            cursors={cursors} choose={(key,id) => setCursors(new Map(cursors).set(key,id))} /> :
          additions.length ? <section className="as-scroll"><Effects a={a} list={additions} /></section> :
          <section className="as-scroll">
            {focus.parent && <h3>{w.within} <button onClick={() => open(focus.parent!)}>{focus.parent.name}</button></h3>}
            {(focus.change?.how === "new" ? touched.filter(p => p.parent === focus.parent) : focus.parent?.children ?? [root])
              .filter(q => q !== focus || focus === root)
              .map(q => <Entry key={q.id} p={q} a={a} proposal={q.change?.how === "new"} />)}
          </section>)}
        {effects && <section className="as-scroll">
          <Effects a={a} list={local} />
        </section>}
        {page.mode === "spoken" && <section className="as-scroll">
          {speaking.slice(0,limit).map(q => <Entry key={q.id} p={q} a={a} go={onGo} />)}
          {speaking.length > limit && <button className="as-more" onClick={() => setLimit(limit+60)}>{w.more}</button>}
        </section>}
        {page.mode === "search" && <section className="as-scroll" key={query}>
          <h3 aria-live="polite"><bdi dir="ltr">{query ? results.length ? w.places(results.length) : w.noMatch : w.areas(root.children.length)}</bdi></h3>
          {(query ? results : root.children).slice(0,limit).map(q => <Entry key={q.id} p={q} a={a} go={onGo} />)}
          {results.length > limit && <button className="as-more" onClick={() => setLimit(limit+60)}>{w.more}</button>}
        </section>}
        {page.mode === "picked" && <section className="as-scroll">{selected.slice(0,limit).map(p => <Entry key={p.id} p={p} a={a} />)}
          {selected.length > limit && <button className="as-more" onClick={() => setLimit(limit+60)}>{w.more}</button>}</section>}
        {links && <section className="as-scroll">
          <div className="as-key">
            {(["supports","rests"] as const).map(k => <button key={k} aria-pressed={way === k} onClick={() => setWay(k)}>{w[k]}</button>)}
            {focus.children.length > 0 && <button aria-pressed={branch} onClick={() => setBranch(!branch)}>{w.branch}</button>}
          </div>
          <h3><bdi dir="ltr">{links.size ? w.places(links.size) : w.none}</bdi></h3>
          {[...links.values()].map(({point, why, hops}) => <div className="as-entry as-route" key={point.id}>
            <small dir="ltr">{w.steps(hops)}</small>
            <div className="as-chain">
              {chain(links,point).map((q,i) => <span key={q.id}>
                {i > 0 && <small>{w.relation(way)}</small>}
                <button className="as-result" title={path(q).map(ancestor => ancestor.name).join(" › ")} onClick={e => open(q,e.shiftKey)}>
                  <span><Flag p={q} a={a} /><bdi>{q.name}</bdi></span>
                </button>
              </span>)}
            </div>
            <div>{why || path(point).slice(1,-1).map(q => q.name).join(" › ")}</div>
          </div>)}
        </section>}
        {review && <section className="as-scroll" key={filter}>
          <p className="as-says"><bdi>{impact.says}</bdi></p>
          <Effects a={a} list={touched} filter={filter} />
        </section>}
      </main>
      <footer className="as-foot">
        <div className="as-context" aria-live="polite">
          {picked.size || select ? <>
            {picked.size ? <button onClick={() => page.mode === "picked" ? back() : push({ mode: "picked" })}>
              <Icon name="select" /><bdi dir="ltr">{w.chosen(picked.size)}</bdi>
            </button> : <span>{w.choose}</span>}
            <button aria-label={w.clear} title={w.clear} onClick={clear}><Icon name="clash" size={14} /></button>
          </> : speaking.length && !speakingNow ? <>
            <Icon name="speaking" />{speaking.slice(0,3).map(p => <button key={p.id} onClick={() => open(p)}><bdi>{p.name}</bdi></button>)}
            {speaking.length > 3 && <button dir="ltr" onClick={() => push({ mode: "spoken" })}>{w.plus(speaking.length-3)}</button>}
          </> : impact?.ask && (isHome || review) ? <button className="as-ask" onClick={talk}><bdi>{impact.ask}</bdi></button> :
            context.length ? <span>{w.ask} <bdi>{context[0]!.name}</bdi></span> :
            <span className="as-hint">{w.branchHint}</span>}
        </div>
        <Composer placeholder={context.length ? w.about(context.length) : impact?.ask && (isHome || review) ? w.answer : w.say} send={submit} />
        {impact && (isHome || review) && <div className="as-tools">
          <button onClick={onLeave}>{w.leave}</button>
          {review ? <button className="as-primary" disabled={excluded.size === touched.length} onClick={() => onTake([...excluded])}>{excluded.size ? w.takeSome(excluded.size) : w.take}</button> :
            <button className="as-primary" onClick={goReview}>{w.review}<Icon name="next" size={15} /></button>}
        </div>}
      </footer>
    </div>
  </dialog>;
}
