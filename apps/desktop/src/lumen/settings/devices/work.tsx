// For which projects a paired computer may have this one work (docs/concepts/swarms). The agreement stands
// with each project, in How she works; here they are only gathered, so a person sees in one place what a
// computer may ask for.

import { useEffect, useState } from "react";
import * as api from "../../../lib/api";
import type { PeerView } from "../../../lib/fleet";
import { useMain } from "../../../main/store";
import { comma } from "../../locale/format";
import { isolated, t } from "../../locale/t";
import { Fact } from "./parts";

interface Found {
  /** The names of the projects it may send work for. */
  agreed: string[];
  /** Those whose answer did not come: never counted as a no. */
  unread: string[];
}

export function MayWorkOn({ peer }: { peer: PeerView }) {
  // only a project with a folder can be worked on; joined to one string, so a new list with the same is no change
  const ids = useMain((s) => s.spaces.filter((p) => p.life === "open" && p.kept_turn === undefined && p.phase !== "closed").map((p) => p.id).join());
  const [found, setFound] = useState<Found | "none" | null>(null);
  useEffect(() => {
    let live = true;
    setFound(null);
    void (async () => {
      const out: Found = { agreed: [], unread: [] };
      // one after the other: the page's own reads go before these
      for (const id of ids ? ids.split(",") : []) {
        const name = useMain.getState().spaces.find((p) => p.id === id)?.name ?? id;
        try {
          const { helpers } = await api.helping(id);
          if (helpers.some((h) => h.device === peer.peer_id && h.agreed)) out.agreed.push(name);
        } catch (e) {
          if (api.isNotBuilt(e)) return live && setFound("none");
          out.unread.push(name);
        }
        if (!live) return;
      }
      setFound(out);
    })();
    return () => {
      live = false;
    };
  }, [ids, peer.peer_id]);
  if (found === "none") return null;
  const names = (some: readonly string[]) => some.map(isolated).join(comma());
  return (
    <Fact label={t("settings.devices.f.work")}>
      {!found ? t("settings.devices.work.reading") : found.agreed.length ? names(found.agreed) : found.unread.length ? null : t("settings.devices.work.none")}
      {found?.unread.length ? <span className="lm-dv-sub">{t("settings.devices.work.unread", { names: names(found.unread) })}</span> : null}
    </Fact>
  );
}
