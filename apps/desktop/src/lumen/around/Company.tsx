// Right of the switch: the person's other devices, each on or off, and how many of their friends are there (ADR 0118).
// Under each opens its panel. The friends' one is where friends will be managed.

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { FriendItem, FriendsAnswer } from "../../lib/contract";
import type { DeviceKind, DevicesView, PeerView } from "../../lib/fleet";
import { lumenRoute, toHash } from "../../main/route";
import { useNow } from "../home/now";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { DeviceGlyph } from "../settings/devices/parts";
import { lettersOf, openSent, useSent } from "../sent/store";
import { letterOf } from "../sent/words";
import { useDevices } from "../settings/devices/store";
import { useCompact } from "../shell/fit";
import { CutText } from "../shell/parts";
import { Pop } from "../shell/Pop";
import { closePop, togglePop, usePop } from "../shell/state";
import { isOn, othersOf } from "./model";
import { followDevices, followFriends, useAround } from "./store";
import "./around.css";
import { friendStands, standsOf, thinksWith } from "./words";

export function Company() {
  const view = useDevices((s) => s.view);
  const friends = useAround((s) => s.friends);
  useEffect(followDevices, []);
  useEffect(followFriends, []);
  if (!view?.peers.length && !friends?.items.length) return null;
  return (
    <div className="lm-company">
      {view?.peers.length ? <Devices view={view} /> : null}
      {friends?.items.length ? <Friends friends={friends} /> : null}
    </div>
  );
}

/** Lit: there. An empty ring: not. */
const Presence = ({ on }: { on: boolean }) => <i className="lm-on" data-on={on ? "" : undefined} aria-hidden="true" />;

/** Somebody or something in a panel: its picture, its name, how it stands, and what else there is to say. */
function Who({ on, picture, name, stands, children }: { on: boolean; picture: ReactNode; name: string; stands: string; children?: ReactNode }) {
  return (
    <li className="lm-peer" data-on={on ? "" : undefined}>
      <span className="lm-peer__pic" aria-hidden="true">
        {picture}
        <Presence on={on} />
      </span>
      <CutText className="lm-peer__name" text={name} dir="auto" />
      <span className="lm-peer__stands">{stands}</span>
      {children}
    </li>
  );
}

// ---------- the devices ----------

/** So many stand in the bar by their names. */
const NAMED = 3;

function Devices({ view }: { view: DevicesView }) {
  const open = usePop((s) => s.open === "computers");
  const ways = useAround((s) => s.ways?.ways);
  const now = useNow();
  const others = useMemo(() => othersOf(view, now), [view, now]);
  const on = others.filter((p) => isOn(p, now)).length;
  const count = t("around.devices.on", { n: on + 1, all: others.length + 1 });
  const box = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLSpanElement>(null);
  const compact = useCompact(box, row, others.map((p) => p.name).join());
  const say = others.map((p) => `${p.name}: ${standsOf(p, now)}`).join(comma());
  return (
    <span ref={box} className="lm-popwrap lm-devs">
      <button type="button" className="lm-devs__all" aria-expanded={open} aria-label={`${t("around.devices")}: ${say}`} title={say} onClick={() => togglePop("computers")}>
        <span ref={row} className="lm-devs__row" data-compact={compact || others.length > NAMED ? "" : undefined}>
          {others.slice(0, NAMED).map((p) => (
            <Named key={p.peer_id} peer={p} on={isOn(p, now)} />
          ))}
          <span className="lm-dev lm-dev--all" data-on={on ? "" : undefined}>
            <Pictured kind="pc" on={on > 0} />
            {count}
          </span>
        </span>
      </button>
      {open ? (
        <Pop name="computers" label={t("around.devices")} aside={<span className="lm-wp__read">{count}</span>}>
          <ul className="lm-people lm-long">
            <Who on picture={<DeviceGlyph kind="pc" />} name={view.self.name} stands={t("around.device.this")}>
              <Thinks with={thinksWith(ways ?? [], undefined)} />
            </Who>
            {others.map((p) => (
              <Who key={p.peer_id} on={isOn(p, now)} picture={<DeviceGlyph kind={p.kind} />} name={p.name} stands={standsOf(p, now)}>
                <Thinks with={p.kind === "pc" ? thinksWith(ways ?? [], p.peer_id) : ""} />
              </Who>
            ))}
          </ul>
          <footer className="lm-wp__foot">
            <a href="#devices" onClick={closePop}>
              {t("around.devices.more")}
            </a>
          </footer>
        </Pop>
      ) : null}
    </span>
  );
}

const Pictured = ({ kind, on }: { kind: DeviceKind; on: boolean }) => (
  <span className="lm-dev__pic">
    <DeviceGlyph kind={kind} />
    <Presence on={on} />
  </span>
);

const Named = ({ peer, on }: { peer: PeerView; on: boolean }) => (
  <span className="lm-dev" data-on={on ? "" : undefined}>
    <Pictured kind={peer.kind} on={on} />
    <span className="lm-dev__name" dir="auto">
      {peer.name}
    </span>
  </span>
);

const Thinks = ({ with: words }: { with: string }) => (words ? <small className="lm-peer__more">{words}</small> : null);

// ---------- the friends ----------

const PEOPLE = (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle cx="9" cy="8.5" r="3.4" />
    <path d="M3 19.5c0-3.4 2.7-5.8 6-5.8s6 2.4 6 5.8" />
    <path d="M15.6 5.4a3.4 3.4 0 0 1 0 6.2M17.6 14.3c2.1.8 3.4 2.8 3.4 5.2" />
  </svg>
);

function Friends({ friends: { items, online } }: { friends: FriendsAnswer }) {
  const open = usePop((s) => s.open === "friends");
  const asked = useAround((s) => s.asked);
  const now = useNow();
  /** Before they were asked, nobody there means nothing. */
  const known = asked || online > 0;
  const fresh = useSent((s) => s.form === "people" && lettersOf(s.items, s.seen).some((x) => x.fresh));
  const say = !known ? t("around.friends.asking") : online ? t("around.friends.on", { n: online }) : t("around.friends.none");
  return (
    <span className="lm-popwrap">
      <button type="button" className="lm-friends" aria-expanded={open} aria-label={`${t("around.friends")}: ${say}`} title={say} onClick={() => togglePop("friends")}>
        {PEOPLE}
        <Presence on={online > 0} />
        {known ? <b>{online}</b> : null}
        {fresh ? <em className="lm-friends__new">{t("sent.friend.new")}</em> : null}
      </button>
      {open ? (
        <Pop name="friends" label={t("around.friends")} aside={<span className="lm-wp__read">{known ? t("around.friends.count", { n: online, all: items.length }) : t("around.friends.asking")}</span>}>
          <ul className="lm-people lm-long">
            {items.map((f) => (
              <Friend key={f.fp} friend={f} now={now} />
            ))}
          </ul>
          <footer className="lm-wp__foot">
            <p>{t("around.friends.seen")}</p>
            <a href="#settings/people" onClick={closePop}>
              {t("around.friends.more")}
            </a>
          </footer>
        </Pop>
      ) : null}
    </span>
  );
}

function Friend({ friend, now }: { friend: FriendItem; now: number }) {
  const { items, seen, form } = useSent();
  // what they sent stands with them: their newest, and how many there are
  const theirs = form === "people" ? lettersOf(items, seen).filter((x) => friend.projects.some((p) => p.space_id === x.space_id)) : [];
  const letter = theirs[0];
  const n = theirs.reduce((all, x) => all + x.versions.length, 0);
  return (
    <Who on={friend.state === "online"} picture={<b>{letterOf(friend.name)}</b>} name={friend.name} stands={friendStands(friend, now)}>
      {letter ? (
        <button
          type="button"
          className="lm-peer__sent"
          data-fresh={letter.fresh ? "" : undefined}
          onClick={() => {
            closePop();
            openSent(letter.share, letter.newest.version, true);
          }}
        >
          <span dir="auto">{letter.newest.title}</span> <small>{letter.fresh ? t("sent.friend.new") : t("sent.friend", { n })}</small>
        </button>
      ) : null}
      {friend.projects.length ? (
        <span className="lm-peer__more">
          {friend.projects.map((p) => (
            <a key={p.space_id} href={toHash(lumenRoute(p.space_id))} dir="auto" onClick={closePop}>
              {p.name}
            </a>
          ))}
        </span>
      ) : null}
    </Who>
  );
}
