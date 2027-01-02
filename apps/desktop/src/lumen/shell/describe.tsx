// How the trusted frame shows the cards no track describes: for each action the daemon files, what a
// signature does (`DOES`) and what is signed, as labelled fields in the reader's words. A value is shown
// whole, as the card carries it. What a describer does not name (`shown`) stays in the sheet's exact
// details, ids and arguments it does not know alike, so nothing a card carries is left out.

import { useEffect, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { App, AppTool, Card, LinkTool, Phrase, PhraseValue } from "../../lib/contract";
import { useMain } from "../../main/store";
import { andList, comma } from "../locale/format";
import { said, worded } from "../locale/said";
import { isolated, t, type MessageKey } from "../locale/t";
import { byHand, channelName, reasonName, sureness } from "../twins/format";
import { registerCard } from "./registry";
import { Signed } from "./signed";
import type { CardView } from "./types";
import { isAsSigned, Written } from "./written";

const DOES_KEYS: Record<string, MessageKey> = {
  propose_brief: "sheet.does.propose_brief",
  add_app: "sheet.does.add_app",
  twin_add: "sheet.does.twin_add",
  forget: "sheet.does.forget",
  remember: "sheet.does.remember",
  run_merge: "sheet.does.run_merge",
  twin_send: "sheet.does.twin_send",
  twin_send_web: "sheet.does.twin_send",
  twin_note: "sheet.does.twin_note",
  page_open: "sheet.does.page_open",
  page_click: "sheet.does.page_click",
  page_fill: "sheet.does.page_fill",
  page_select: "sheet.does.page_select",
  page_submit: "sheet.does.page_submit",
  page_upload: "sheet.does.page_upload",
  page_download: "sheet.does.page_download",
  wheel_handoff: "sheet.does.wheel_handoff",
  setup_act: "sheet.does.setup_act",
  app_act: "sheet.does.app_act",
  agent_grant: "sheet.does.agent_grant",
  people_admit: "sheet.does.people_admit",
  link_grant: "sheet.does.link_grant",
  project_start: "sheet.does.project_start",
  site_trust: "sheet.does.site_trust",
  source_read: "sheet.does.source_read",
  record_put: "sheet.does.record_put",
  usage_set: "sheet.does.usage_set",
  schedule_fetch: "sheet.does.schedule_fetch",
  goal_done: "sheet.does.goal_done",
  page_tell: "sheet.does.page_tell",
  hand_over: "sheet.does.hand_over",
};

/** The actions with a sentence for what a signature does. */
export const DOES: Readonly<Record<string, MessageKey>> = DOES_KEYS;

/** What a signature does, for this card; undefined for an action with no words. */
export function doesOf(card: Card): string | undefined {
  const a = card.args;
  // A message on a channel the person sends by hand: signing it sends nothing.
  if (card.action === "twin_send" && typeof a.channel === "string" && byHand(a.channel as never)) return t("sheet.does.twin_copy");
  if (card.action === "run_merge" && typeof a.sends === "string" && a.sends) return t("sheet.does.run_merge.sends", { remote: isolated(a.sends) });
  if (card.action === "remember" && a.replaces) return t("sheet.does.remember.replace");
  const key = DOES[card.action];
  return key ? t(key) : undefined;
}

type Args = Record<string, unknown>;

const object = (v: unknown): v is Args => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (v: unknown) => v !== undefined && v !== null;
const phraseOf = (v: unknown): v is Phrase => object(v) && typeof v.code === "string";

/** A value the daemon put in the card's title, for what its args do not carry; in the reader's words. */
function fromTitle(card: Card, name: string): string | number | undefined {
  const find = (p: Phrase | undefined): PhraseValue | undefined => {
    if (!p) return undefined;
    if (name in (p.values ?? {})) return p.values[name];
    for (const v of Object.values(p.values ?? {})) {
      const found = phraseOf(v) ? find(v) : undefined;
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const v = find(card.label_code);
  if (typeof v === "string" || typeof v === "number") return v;
  return phraseOf(v) ? said("", v) : undefined;
}

/** The fields of one card as they are added, with the args each one carries whole. */
function view(args: Args) {
  const fields: [string, ReactNode][] = [];
  const shown: string[] = [];
  return {
    fields,
    shown,
    /** A field of the arg at `path` ("url", or "args.value"), when the card has it. */
    arg(label: MessageKey, path: string, words?: (v: unknown) => ReactNode) {
      const v = path.split(".").reduce<unknown>((o, k) => (object(o) ? o[k] : undefined), args);
      if (!has(v)) return;
      fields.push([t(label), words ? words(v) : <Signed value={v} />]);
      shown.push(path);
    },
    /** Words an agent or an app wrote, laid out. Where that changes a letter of them, they stand among the exact
     *  details too, as they are signed. */
    words(label: MessageKey, path: string) {
      const v = args[path];
      if (typeof v !== "string") return this.arg(label, path);
      fields.push([t(label), <Written words={v} />]);
      if (isAsSigned(v)) shown.push(path);
    },
    add(label: MessageKey, value: ReactNode | undefined) {
      if (value !== undefined && value !== "") fields.push([t(label), value]);
    },
  };
}

const bytes = (v: unknown) => (typeof v === "number" ? t("sheet.value.bytes", { n: v }) : <Signed value={v} />);

/** A word for a closed set of values; a value outside it is shown as it is. */
const among = (words: Record<string, MessageKey>) => (v: unknown) => (typeof v === "string" && words[v] ? t(words[v]!) : <Signed value={v} />);

/** So long is a line of what a tool is given, before it is held as a text of its own. */
const A_LINE = 320;
const isText = (v: unknown): v is string => typeof v === "string" && (v.length > A_LINE || v.trim().includes("\n"));

/** Each of a tool's arguments under its own name, which is the app's word, not ours. A text is shown as it is signed, and
 *  laid out when that is asked for: in a script or a pattern a star or a hash is no mark of Markdown. */
function eachArg(out: ReturnType<typeof view>, args: Args, path: string) {
  const v = args[path];
  if (!object(v)) return;
  for (const [name, value] of Object.entries(v)) out.fields.push([t("sheet.field.arg", { name }), isText(value) ? <Written key={name} words={value} exact /> : <Signed key={name} value={value} />]);
  if (!Object.keys(v).length) out.add("sheet.field.args", t("sheet.value.none"));
  out.shown.push(path);
}

/** What `read` answers once, while the card is on the sheet; `fallback` until then and when it cannot. */
function Asked({ read, fallback, of }: { read: () => Promise<string | undefined>; fallback: ReactNode; of: string }) {
  const [found, setFound] = useState<string>();
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(read)
      .then((v) => live && setFound(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `of` names what `read` reads
  }, [of]);
  return <>{found ?? fallback}</>;
}

const appName = (card: Card, id: unknown) => (
  <Asked of={`${card.space_id}:${String(id)}`} fallback={String(id ?? "")} read={async () => (await api.spaceApps(card.space_id)).find((a) => a.app_id === id)?.label} />
);

/** What a tool does, in its app's own words, and small beside it the name that is signed. Until it is read, and where
 *  the app says nothing, the name alone. `is`: the one that is meant, among the tools of an app here or on a paired computer. */
function Tool({ card, name, is }: { card: Card; name: string; is: (app: App, where: string, tool: AppTool) => boolean }) {
  const [found, setFound] = useState<{ does: string; app: string; tool: string }>();
  useEffect(() => {
    let live = true;
    void Promise.resolve()
      .then(() => api.spaceApps(card.space_id))
      .then((apps) => {
        for (const app of apps)
          for (const at of [{ where: "", tools: app.tools }, ...app.remotes.map((r) => ({ where: r.device, tools: r.tools }))]) {
            const tool = at.tools.find((x) => is(app, at.where, x));
            if (tool?.description && live) return setFound({ does: tool.description, app: app.label, tool: tool.name });
          }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `name` is what `is` looks for
  }, [card.space_id, name]);
  if (!found) return <bdi>{name}</bdi>;
  return (
    <>
      {/* in quotation marks: it is the app that says so, and nobody has checked it */}
      <bdi>{t("sheet.tool.says", { what: found.does })}</bdi>
      <small className="lm-sg-named">{t("sheet.tool.named", { app: found.app, tool: found.tool })}</small>
    </>
  );
}

/** As the daemon names a tool to an agent: the app, the computer it is on, and the app's own name for it. */
const offeredAs = (app: App, where: string, tool: AppTool) =>
  `${app.slug}${where ? `_on_${where.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || "device"}` : ""}__${tool.name}`;

const link = async (id: unknown) => (await api.links()).find((l) => l.id === id);

const setting = async (key: unknown) => worded(await api.usageSettings()).find((s) => s.key === key);

const UNITS: Record<string, MessageKey> = {
  percent: "sheet.unit.percent",
  hours: "sheet.unit.hours",
  minutes: "sheet.unit.minutes",
  days: "sheet.unit.days",
  USD: "sheet.unit.usd",
};

/** A setting's value with its unit; null is the default put back. */
function amount(v: unknown, unit?: string): string {
  if (v === null || v === undefined) return t("sheet.value.default");
  if (typeof v === "boolean") return t(v ? "sheet.value.on" : "sheet.value.off");
  const words = unit ? UNITS[unit] : undefined;
  return words ? t(words, { value: String(v) }) : String(v);
}

// ---------- the describers ----------

/** A hand of her browser on a page: where, which element, and what it is given. */
function page(card: Card): CardView {
  const a = card.args;
  const out = view(a);
  const hand = object(a.args) ? a.args : {};
  if (card.action === "page_open") {
    out.arg("sheet.field.address", "url");
    out.arg("sheet.field.site", "origin");
    return out;
  }
  if (card.action === "page_upload") {
    out.add("sheet.field.file", fromTitle(card, "name") as string | undefined);
    const size = fromTitle(card, "size");
    out.add("sheet.field.size", size === undefined ? undefined : bytes(size));
  }
  out.arg("sheet.field.site", "origin");
  out.arg("sheet.field.page", "url");
  out.arg("sheet.field.element", "args.expect");
  if (typeof hand.value === "string") out.arg("sheet.field.value", "args.value");
  out.arg("sheet.field.need", "args.say");
  return out;
}

const APP_KIND: Record<string, MessageKey> = {
  website: "sheet.app.website",
  local_page: "sheet.app.local_page",
  mcp_http: "sheet.app.mcp_http",
  mcp_stdio: "sheet.app.mcp_stdio",
};

const LINK_TOOL: Record<LinkTool, MessageKey> = {
  projects_list: "sheet.link.projects_list",
  cards_waiting: "sheet.link.cards_waiting",
  routines_list: "sheet.link.routines_list",
  show_report: "sheet.link.show_report",
  ask_athena: "sheet.link.ask_athena",
  routine_run: "sheet.link.routine_run",
  project_propose: "sheet.link.project_propose",
  card_status: "sheet.link.card_status",
  devices_list: "sheet.link.devices_list",
  device_connect: "sheet.link.device_connect",
  device_connect_status: "sheet.link.device_connect_status",
  device_message: "sheet.link.device_message",
  device_check: "sheet.link.device_check",
  project_show: "sheet.link.project_show",
  project_add: "sheet.link.project_add",
  project_configure: "sheet.link.project_configure",
  project_plan: "sheet.link.project_plan",
  project_share: "sheet.link.project_share",
  project_offers: "sheet.link.project_offers",
  project_take: "sheet.link.project_take",
  work_settings: "sheet.link.work_settings",
  project_page: "sheet.link.project_page",
  project_page_put: "sheet.link.project_page_put",
  project_page_back: "sheet.link.project_page_back",
  setup_show: "sheet.link.setup_show",
  setup_change: "sheet.link.setup_change",
};

const SETUP_STEP: Record<string, MessageKey> = {
  install_overlay: "sheet.setup.install_overlay",
  overlay_login: "sheet.setup.overlay_login",
  firewall_allow: "sheet.setup.firewall_allow",
  open_pairing: "sheet.setup.open_pairing",
};

/** The daemon's taint words (`read`), in the reader's language when the title filed them as codes. */
const readFrom = (card: Card) => (v: unknown) => fromTitle(card, "read") ?? <Signed value={v} />;

const DESCRIBE: Record<string, (card: Card) => CardView> = {
  page_open: page,
  page_click: page,
  page_fill: page,
  page_select: page,
  page_submit: page,
  page_upload: page,
  page_download: page,
  wheel_handoff: page,

  app_act: (card) => {
    const out = view(card.args);
    if (has(card.args.app_id)) out.add("sheet.field.app", appName(card, card.args.app_id));
    const { tool, app_id } = card.args;
    if (typeof tool === "string") {
      out.add("sheet.field.tool", <Tool card={card} name={tool} is={(app, _, x) => app.app_id === app_id && x.name === tool} />);
      out.shown.push("tool");
    }
    eachArg(out, card.args, "arguments");
    return out;
  },

  add_app: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.appKind", "kind", among(APP_KIND));
    out.arg("sheet.field.appName", "label");
    out.arg("sheet.field.address", "address");
    out.arg("sheet.field.command", "argv");
    return out;
  },

  // its title says why; what a signature does stands under it
  twin_add: (card) => {
    const out = view(card.args);
    const { why, channels } = card.args;
    if (typeof why === "string" && card.label.includes(why)) out.shown.push("why");
    if (Array.isArray(channels) && channels.length) out.add("sheet.field.writes_in", andList(channels.map(channelName)));
    if (Array.isArray(channels)) out.shown.push("channels");
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  link_grant: (card) => {
    const a = card.args;
    const out = view(a);
    const of = String(a.link_id);
    out.add("sheet.field.app", <Asked of={`${of}:name`} fallback={t("sheet.value.inTitle")} read={async () => (await link(a.link_id))?.label} />);
    out.arg("sheet.field.may", "tools", (v) =>
      Array.isArray(v) ? (
        <ul className="lm-meta__list">
          {v.map((tool) => (
            <li key={String(tool)}>{among(LINK_TOOL)(tool)}</li>
          ))}
        </ul>
      ) : (
        <Signed value={v} />
      ),
    );
    out.add(
      "sheet.field.projects",
      <Asked
        of={`${of}:where`}
        fallback={t("sheet.value.inTitle")}
        read={async () => {
          const found = await link(a.link_id);
          if (!found) return undefined;
          if (!found.space_ids) return t("sheet.value.everyProject");
          const spaces = useMain.getState().spaces;
          return found.space_ids.map((id) => spaces.find((s) => s.id === id)?.name ?? id).join(comma());
        }}
      />,
    );
    out.add("sheet.field.until", t("sheet.value.untilRevoked"));
    return out;
  },

  project_start: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.name", "name");
    out.words("sheet.field.brief", "purpose");
    out.add("sheet.field.askedBy", <Asked of={String(card.args.link_id)} fallback={t("sheet.value.anApp")} read={async () => (await link(card.args.link_id))?.label} />);
    out.add("sheet.field.connected", t("sheet.value.none"));
    return out;
  },

  agent_grant: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.agent", "label");
    const { tools } = card.args;
    // the names as they are signed stay among the exact details
    if (Array.isArray(tools))
      out.add(
        "sheet.field.tools",
        <ul className="lm-sg-plain">
          {tools.map((name) => (
            <li key={String(name)}>
              <Tool card={card} name={String(name)} is={(app, where, x) => offeredAs(app, where, x) === name} />
            </li>
          ))}
        </ul>,
      );
    out.arg("sheet.field.calls", "max_calls", (v) => (typeof v === "number" ? t("sheet.value.times", { n: v }) : <Signed value={v} />));
    out.arg("sheet.field.for", "minutes", (v) => (typeof v === "number" ? t("sheet.value.minutes", { n: v }) : <Signed value={v} />));
    out.arg("sheet.field.fileBytes", "file_bytes", bytes);
    return out;
  },

  people_admit: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.person", "name");
    out.arg("sheet.field.role", "role", among({ viewer: "sheet.role.viewer", contributor: "sheet.role.contributor" }));
    out.arg("sheet.field.code", "code");
    return out;
  },

  forget: (card) => {
    const out = view(card.args);
    if (typeof card.args.text === "string") out.arg("sheet.field.forgets", "text");
    else out.add("sheet.field.forgets.title", fromTitle(card, "line") as string | undefined);
    return out;
  },

  remember: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.fact", "text");
    if (typeof card.args.old === "string") out.arg("sheet.field.replaced.whole", "old");
    else out.add("sheet.field.replaced", fromTitle(card, "old") as string | undefined);
    out.arg("sheet.field.asked", "by", among({ athena: "sheet.value.athena", agent: "sheet.value.agent" }));
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  usage_set: (card) => {
    const a = card.args;
    const out = view(a);
    const key = String(a.key);
    out.add("sheet.field.setting", <Asked of={`${key}:label`} fallback={key} read={async () => (await setting(a.key))?.label} />);
    out.add(
      "sheet.field.now",
      <Asked
        of={`${key}:now`}
        fallback={t("sheet.value.inTitle")}
        read={async () => {
          const found = await setting(a.key);
          return found && amount(found.value ?? found.default ?? null, found.unit);
        }}
      />,
    );
    if ("value" in a)
      out.fields.push([t("sheet.field.newValue"), <Asked key="new" of={`${key}:new`} fallback={amount(a.value)} read={async () => amount(a.value, (await setting(a.key))?.unit)} />]);
    out.shown.push("key", "value");
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  schedule_fetch: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.name", "name");
    out.arg("sheet.field.address", "url");
    out.arg("sheet.field.keeps", "ask");
    out.arg("sheet.field.when", "at", (v) => t("sheet.value.daily", { at: String(v) }));
    out.arg("sheet.field.when", "every_minutes", (v) => (typeof v === "number" ? t("sheet.value.every", { n: v }) : <Signed value={v} />));
    out.arg("sheet.field.trusts", "trust");
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  page_tell: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.tells", "words");
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  // A source this project had no signature for (ADR 0139); `kind` says which field it is, `ref` its address.
  source_read: (card) => {
    const out = view(card.args);
    out.arg(card.args.kind === "picture" ? "sheet.field.looks" : "sheet.field.reads", "label");
    out.arg("sheet.field.address", "ref");
    out.shown.push("kind");
    return out;
  },

  goal_done: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.goal", "title");
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  hand_over: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.handed_to", "name");
    out.words("sheet.field.task", "task");
    out.arg("sheet.field.read", "read", readFrom(card));
    return out;
  },

  setup_act: (card) => {
    const out = view(card.args);
    out.arg("sheet.field.step", "tool", among(SETUP_STEP));
    out.arg("sheet.field.pairs", "kind", among({ pc: "sheet.setup.pc", phone: "sheet.setup.phone" }));
    return out;
  },

  twin_note: (card) => {
    const a = card.args;
    const out = view(a);
    out.arg("sheet.field.notionPage", "where");
    out.arg("sheet.field.title", "subject");
    out.arg("twins.card.sure", "confidence", (v) => (typeof v === "number" ? sureness(v, typeof a.bar === "number" ? a.bar : undefined) : <Signed value={v} />));
    out.arg("twins.card.why", "reason", (v) => reasonName(String(v)));
    const risks = Array.isArray(a.risks) ? a.risks.filter((r): r is string => typeof r === "string") : [];
    // The words themselves stand in the sheet's text box.
    out.shown.push("text", "bar", "risks");
    return { ...out, checks: risks.map((r) => ({ text: t("twins.card.risk", { risk: r }), warn: true })) };
  },
};

for (const [action, describe] of Object.entries(DESCRIBE)) registerCard(action, describe);

/** What of a card's args no field carries whole, by the paths `shown` names; undefined when nothing. */
export function leftover(args: Args, shown: readonly string[], hidden: ReadonlySet<string> = new Set()): Args | undefined {
  const out: Args = {};
  for (const [k, v] of Object.entries(args)) {
    if (hidden.has(k) || shown.includes(k)) continue;
    const under = shown.filter((p) => p.startsWith(`${k}.`)).map((p) => p.slice(k.length + 1));
    if (under.length && object(v)) {
      const rest = leftover(v, under);
      if (rest) out[k] = rest;
    } else out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}
