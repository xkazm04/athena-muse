// The sheet of the first press: who can be asked, with a switch each, what is sent and what it uses, the exact words,
// then Ask. A switch turned on here is the person's yes to that maker, kept with its day (ADR NEXT-co).

import { useMain } from "../../main/store";
import type { ConsultMaker, ConsultSeat } from "../../lib/contract";
import { said } from "../locale/said";
import { isolated, t } from "../locale/t";
import { Switch } from "../settings/parts";
import { Pop } from "../shell/Pop";
import { closePop } from "../shell/state";
import { allow, asked, askNow, lookAgain, useConsult } from "./store";
import { Told } from "./Told";
import { makerName, wayWords } from "./words";

export function toSettings(): void {
  closePop();
  useMain.getState().navigate({ view: "settings", item: "engine" });
}

export function Consent() {
  const view = useConsult((s) => s.view);
  const makers = useConsult((s) => s.makers);
  const problem = useConsult((s) => s.problem);
  const busy = useConsult((s) => s.busy);
  const off = view?.off_code ?? makers?.off_code;
  const settings = (
    <button type="button" className="lm-link" onClick={toSettings}>
      {t("consult.settings")}
    </button>
  );
  if (off)
    return (
      <Pop name="consult" label={t("consult.sheet")}>
        <p className="lm-cs-p">{said("", off)}</p>
        <div className="lm-cs-foot">{settings}</div>
      </Pop>
    );
  const can = asked(view).some((s) => s.can);
  return (
    <Pop name="consult" label={t("consult.sheet")}>
      {makers ? (
        <ul className="lm-cs-who">
          {makers.makers.map((m) => (
            <Maker key={m.maker} m={m} seat={view?.seats.find((s) => s.maker === m.maker)} busy={busy} />
          ))}
        </ul>
      ) : problem ? null : (
        <p className="lm-cs-p">{t("consult.sheet.loading")}</p>
      )}
      {makers?.makers.some((m) => !m.ready) ? (
        <button type="button" className="lm-link lm-cs-again" disabled={busy} onClick={() => void lookAgain()}>
          {t("consult.set.check")}
        </button>
      ) : null}
      <p className="lm-cs-p">{t("consult.sheet.sent")}</p>
      <p className="lm-cs-p">
        {t("consult.sheet.uses")} {t("consult.sheet.stays")}
      </p>
      {view?.would_send ? (
        <details className="lm-cs-sent">
          <summary>{t("consult.sheet.words")}</summary>
          <pre dir="auto" tabIndex={0}>
            {view.would_send}
          </pre>
        </details>
      ) : null}
      {problem ? (
        <p className="lm-cs-p" role="alert">
          {t("consult.failed", { reason: problem })}
        </p>
      ) : null}
      <div className="lm-cs-foot">
        {settings}
        {can ? null : <small>{t("consult.sheet.none")}</small>}
        <button type="button" className="lm-btn" data-primary="" disabled={!can || busy} onClick={() => void askNow()}>
          {t("consult.sheet.go")}
        </button>
      </div>
    </Pop>
  );
}

function Maker({ m, seat, busy }: { m: ConsultMaker; seat?: ConsultSeat; busy: boolean }) {
  const why = m.why_code ? said("", m.why_code) : "";
  const more = [seat?.same ? t("consult.sameMaker") : "", m.note_code ? said("", m.note_code) : "", seat?.note_code ? said("", seat.note_code) : ""].filter(Boolean);
  return (
    <li>
      <Switch on={m.on} label={makerName(m.maker)} hint={<Told text={why || [wayWords(m.engine), ...more].map(isolated).join(" · ")} />} onChange={(on) => void allow(m.maker, { on })} busy={busy || (!m.ready && !m.on)} />
    </li>
  );
}
