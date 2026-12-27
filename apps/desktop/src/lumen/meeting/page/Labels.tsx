// The blueprint: every part of her on a wire, with what it is set to. A dashed wire is still open, a solid one is
// decided. The scene places the labels and draws the wires (meeting/stage); here are only their words. They can
// be touched while the whole blueprint is open: a touch asks that question again.

import { type RefObject } from "react";
import { t, type MessageKey } from "../../locale/t";
import { LABELS } from "../view";
import { Mark } from "./marks";
import { dirFor, ownDir, type Part, useView } from "./part";

export function Labels({ view, meeting, host, wires }: Part & { host: RefObject<HTMLDivElement>; wires: RefObject<SVGSVGElement> }) {
  const labels = useView(view, (v) => v.labels);
  const about = useView(view, (v) => v.about);
  const blueprint = useView(view, (v) => v.blueprint);
  const own = ownDir();
  return (
    <>
      <svg ref={wires} className="lm-mt-wires" aria-hidden="true" focusable="false" />
      <div ref={host} className="lm-mt-labels" data-apart={blueprint ? "" : undefined}>
        {LABELS.map((id) => {
          const l = labels[id];
          const open = blueprint && (l.at === "set" || l.at === "later");
          return (
            <button
              key={id}
              type="button"
              className="lm-mt-label"
              data-label={id}
              data-at={l.at}
              data-lit={l.lit ? "" : undefined}
              data-now={about === id ? "" : undefined}
              tabIndex={open ? 0 : -1}
              aria-hidden={l.at === "" || undefined}
              disabled={!open}
              onClick={() => meeting?.label(id)}
            >
              <span className="lm-mt-label__name" dir={own}>
                {t(`meet.label.${id}` as MessageKey)}
              </span>
              {l.value ? (
                <span className="lm-mt-label__value" dir={dirFor(l.value) ?? own}>
                  {l.mark ? <Mark id={l.mark} /> : null}
                  {l.value}
                </span>
              ) : null}
              {l.busy ? (
                <span className="lm-mt-label__busy" dir={own}>
                  {l.busy}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </>
  );
}
