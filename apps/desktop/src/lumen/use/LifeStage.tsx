// The Use stage by how the project lives (docs/concepts/next-gen-ui/LIFECYCLE.md): a need not kept yet and
// an open-ended project have their own compositions; a static project is its report, under what changed.

import { NeedStage } from "../needs/NeedStage";
import { WorkStage } from "../openwork/WorkStage";
import type { StageProps } from "../shell/types";
import { SinceStrip } from "../standing/SinceStrip";
import { UseStage } from "./UseStage";

export function LifeStage(props: StageProps) {
  const life = props.project?.life;
  if (life === "once") return <NeedStage {...props} />;
  if (life === "open") return <WorkStage {...props} />;
  return (
    <>
      <SinceStrip spaceId={props.project?.id ?? ""} />
      <UseStage {...props} />
    </>
  );
}
