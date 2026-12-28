// The question on screen and the others who may be asked about it (ADR NEXT-co): read from the daemon, asked only
// on the person's press. One question is open at a time, so one is held; what was asked about another comes back
// from the daemon when that one is opened again.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { Answer, AppEvent, Consult, ConsultMakerBody, ConsultMakers, Consults, ConsultSurface, KeyProvider } from "../../lib/contract";
import { closePop, usePop } from "../shell/state";
import { refusal } from "../locale/said";
import { t } from "../locale/t";

export interface About {
  surface: ConsultSurface;
  ref: string;
}

interface State {
  about: About | null;
  view: Consults | null;
  makers: ConsultMakers | null;
  /** What the panel shows: who is asked, or what they said. */
  panel: "who" | "said";
  /** Why the last read or press did not work. */
  problem: string;
  busy: boolean;
  /** Pointed at, or in focus: a maker in the panel lights the answers it chose, an answer lights its makers. */
  lit: { maker?: KeyProvider; option?: string } | null;
}

const EMPTY: State = { about: null, view: null, makers: null, panel: "who", problem: "", busy: false, lit: null };

export const useConsult = create<State>()(() => ({ ...EMPTY }));

/** Asked about a question that was then left: its answer closes the question before anybody is told. */
let behind: Consult | null = null;

const is = (a: About | null, b: About) => a?.surface === b.surface && a.ref === b.ref;

/** Reads the question's own again; an answer that comes after another question was opened is not drawn. */
export async function readConsults(about: About): Promise<void> {
  try {
    const view = (await api.consults(about.surface, about.ref)) ?? null;
    if (is(useConsult.getState().about, about)) useConsult.setState({ view });
  } catch (e) {
    // the button still stands; its press says what is wrong
    if (is(useConsult.getState().about, about)) useConsult.setState({ problem: refusal(e, t("settings.problem.unknown")) });
  }
}

function keepBehind(): void {
  const c = latest(useConsult.getState());
  if (c?.state === "asking") behind = c;
}

/** This question is on screen now. */
export function openConsult(about: About): void {
  if (is(useConsult.getState().about, about)) return;
  keepBehind();
  useConsult.setState({ ...EMPTY, about });
  void readConsults(about);
}

export function leaveConsult(about: About): void {
  if (!is(useConsult.getState().about, about)) return;
  if (usePop.getState().open === "consult") closePop();
  keepBehind();
  useConsult.setState({ ...EMPTY });
}

/** The newest asking about the question on screen. */
export const latest = (s: State): Consult | null => s.view?.consults[0] ?? null;

/** Who a press asks now. */
export const asked = (view: Consults | null) => (view?.seats ?? []).filter((s) => s.on);

async function doing(work: () => Promise<void>): Promise<void> {
  if (useConsult.getState().busy) return;
  useConsult.setState({ busy: true, problem: "" });
  try {
    await work();
  } catch (e) {
    useConsult.setState({ problem: refusal(e, t("settings.problem.unknown")) });
  } finally {
    useConsult.setState({ busy: false });
  }
}

/** Puts one asking at its place in what is on screen. */
function put(c: Consult | undefined): void {
  const { about, view } = useConsult.getState();
  if (!c || !view || !about || !is(about, { surface: c.surface, ref: c.ref })) return;
  const rest = view.consults.filter((x) => x.id !== c.id);
  const at = Math.max(0, view.consults.findIndex((x) => x.id === c.id));
  useConsult.setState({ view: { ...view, consults: [...rest.slice(0, at), c, ...rest.slice(at)] } });
}

export const light = (lit: State["lit"]): void => useConsult.setState({ lit });

export function openPanel(panel: State["panel"]): void {
  useConsult.setState({ panel });
  usePop.setState({ open: "consult" });
  if (panel === "who") void readMakers();
}

export async function readMakers(again = false): Promise<void> {
  try {
    useConsult.setState({ makers: (await api.consultMakers({ again })) ?? null });
  } catch (e) {
    useConsult.setState({ problem: refusal(e, t("settings.problem.unknown")) });
  }
}

/** The person installed or signed in a program meanwhile. */
export const lookAgain = (): Promise<void> => doing(() => readMakers(true));

/** Asks everybody who is switched on. */
export const askNow = (): Promise<void> =>
  doing(async () => {
    const { about } = useConsult.getState();
    if (!about) return;
    const c = await api.askConsult(about.surface, about.ref);
    closePop();
    put(c);
    // an answer may have come before the press was answered
    await readConsults(about);
  });

/** The button, and C. The first press says who can be asked and what is sent; from then on it asks at once,
 *  and once there is an answer it opens it: asking again is its own press there. */
export function press(): void {
  const s = useConsult.getState();
  if (!s.about) return;
  if (usePop.getState().open === "consult") return void closePop();
  // pressed before it was read who is on: that is read first, so nobody who said yes is asked again
  if (!s.view && !s.problem) return void readConsults(s.about).then(() => (useConsult.getState().view ? press() : openPanel("who")));
  if (s.view?.off_code) return openPanel("who");
  if (latest(s)) return openPanel("said");
  if (!asked(s.view).some((x) => x.can)) return openPanel("who");
  void askNow();
}

/** C, where a question that can be asked about is on screen. */
export function pressConsult(): boolean {
  if (!useConsult.getState().about) return false;
  press();
  return true;
}

export const stopNow = (): Promise<void> =>
  doing(async () => {
    const c = latest(useConsult.getState());
    if (c?.state === "asking") put(await api.stopConsult(c.id));
  });

/** What came of a maker's own answer; the words themselves go into the person's own, which they send. */
export const cameOf = (c: Consult, seat: Consult["said"][number]["seat"]["engine"], took: boolean): Promise<void> =>
  doing(async () => put(await api.takeConsult(c.id, { seat, took })));

export const allow = (maker: KeyProvider, body: ConsultMakerBody): Promise<void> =>
  doing(async () => {
    useConsult.setState({ makers: (await api.setConsultMaker(maker, body)) ?? null });
    const { about } = useConsult.getState();
    if (about) await readConsults(about);
  });

/** The person answered: whoever still thinks about that question is stopped. */
export function stopAnswered(ref: (question: string) => string, answers: readonly Answer[]): void {
  for (const c of new Set([latest(useConsult.getState()), behind])) {
    if (c?.state !== "asking" || !answers.some((a) => ref(a.question) === c.ref && Date.parse(a.at) >= Date.parse(c.started))) continue;
    if (c === behind) behind = null;
    // one that ended by itself in the meantime needs no stopping
    void api.stopConsult(c.id)?.catch(() => undefined);
  }
}

export function onConsultEvent(e: AppEvent): void {
  const { about } = useConsult.getState();
  // `settings`: local-only or a key changed who can be asked
  if (about && (e.type === "consult_changed" || e.type === "resync" || e.type === "settings" || e.type === "engine")) void readConsults(about);
}

export function resetConsult(): void {
  behind = null;
  useConsult.setState({ ...EMPTY });
}
