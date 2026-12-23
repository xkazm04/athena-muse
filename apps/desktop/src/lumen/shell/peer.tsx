// An app's tool offered by a paired computer runs there (ADR 0026), so the sheet's foot names that
// computer. The project's apps hold its name; until they are read it is "a paired computer".

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import { t } from "../locale/t";

export function PeerNote({ spaceId, peerId, simulated }: { spaceId: string; peerId: string; simulated: boolean }) {
  const [device, setDevice] = useState("");
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => api.spaceApps(spaceId))
      .then((apps) => {
        const found = apps.flatMap((a) => a.remotes).find((r) => r.peer_id === peerId);
        if (live && found) setDevice(found.device);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [spaceId, peerId]);
  const where = device || t("sheet.peer.unnamed");
  return <>{t(simulated ? "sheet.note.peer.simulated" : "sheet.note.peer", { device: where })}</>;
}
