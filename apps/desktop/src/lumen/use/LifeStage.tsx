// The Use stage by how the project lives (docs/concepts/next-gen-ui/LIFECYCLE.md): a need not kept yet and
// an open-ended project have their own compositions; a static project is its report, under what changed. A
// project kept from a need stays that report even when kept open: it is the page the person kept.

import { NeedStage } from "../needs/NeedStage";
import { WorkStage } from "../openwork/WorkStage";
import { onWorkView } from "../shell/Head";
import type { StageProps } from "../shell/types";
import { SinceStrip } from "../standing/SinceStrip";
import { UseStage } from "./UseStage";

export function LifeStage(props: StageProps) {
  if (props.project?.life === "once") return <NeedStage {...props} />;
  if (props.project && onWorkView(props.project)) return <WorkStage {...props} />;
  return (
    <>
      <SinceStrip spaceId={props.project?.id ?? ""} />
      <UseStage {...props} />
    </>
  );
}
