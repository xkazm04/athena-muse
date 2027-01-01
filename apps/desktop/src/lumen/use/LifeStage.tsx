// The Use stage by how the project lives (docs/concepts/next-gen-ui/LIFECYCLE.md): a need not kept yet and
// an open-ended project have their own compositions; a static project is its report, under what changed, and
// an open-ended one shows what changed above its own work too. An open-ended project kept from a need opens
// on its roadmap, and shows the page it was kept with when the person asks for it (openwork/view.tsx). One added from a folder
// may have a page of its own beside the work view (front/FrontStage.tsx).

import { NeedStage } from "../needs/NeedStage";
import { FrontStage } from "../front/FrontStage";
import { useFront } from "../front/read";
import type { Led } from "../openwork/model";
import { useOnKeptPage } from "../openwork/view";
import { WorkStage } from "../openwork/WorkStage";
import { Page } from "../pages/Page";
import { usePageOf } from "../pages/here";
import { setDraft } from "../shell/drafts";
import { onWorkView } from "../shell/Head";
import type { StageProps } from "../shell/types";
import { SinceStrip } from "../standing/SinceStrip";
import type { ReactNode } from "react";
import { useOpens } from "./opens";
import { UseStage } from "./UseStage";

export function LifeStage(props: StageProps) {
  const page = useOnKeptPage(props.project);
  // a page of its own takes the place of the report (docs/features/pages.md)
  const own = usePageOf(props.project && props.project.life !== "once" ? props.project.id : "");
  const front = useFront(props.project);
  const pressed = useOpens((s) => (s.space === props.project?.id ? s.opens : undefined));
  if (props.project?.life === "once") return <NeedStage {...props} />;
  if (own.waits || front.waits) return <div className="lm-canvas" aria-busy="true" />;
  if (own.view && props.project) {
    const { id, name } = props.project;
    return <Page key={id} space={id} name={name} view={own.view} beat={own.beat} opens={pressed} onView={own.put} onAsk={(words) => setDraft(id, words)} />;
  }
  // one strip above either, in the same place, so changing between them is not leaving the project
  const work = !!props.project && onWorkView(props.project) && !page;
  const whole = (ways?: ReactNode, line?: ReactNode, led?: Led | null) => (
    <>
      <SinceStrip spaceId={props.project?.id ?? ""} offer={!work} />
      {line}
      {work ? <WorkStage {...props} ways={ways} led={led} /> : <UseStage {...props} />}
    </>
  );
  // the page over its folder's files, with the work view one press away (ADR 0240)
  if (work && props.project && front.view) return <FrontStage key={props.project.id} project={props.project} view={front.view} onView={front.put} work={whole} />;
  return whole();
}
