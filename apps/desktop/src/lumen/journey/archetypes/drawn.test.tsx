// Each of the prototype's five blueprints, drawn whole and in the wing from its parts alone: every part is
// named once, with no picture of what was asked beside it.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { registerBuildStage } from "../register";
import { useJourneyRegistry } from "../registry";
import { evaluate, type ShownPart } from "../rules";
import { GOLDEN } from "../testing/golden";

registerBuildStage();
afterEach(cleanup);

describe("a blueprint from its parts", () => {
  for (const plan of GOLDEN)
    for (const narrow of [false, true])
      it(`${plan.archetype}, ${narrow ? "in the wing" : "whole"}: every part by its name`, () => {
        const answers = Object.fromEntries(plan.questions.map((q) => [q.id, q.suggest]));
        const parts: ShownPart[] = [...evaluate(plan, answers).values()].map((p) => ({ ...p, state: "set" as const }));
        const { Component } = useJourneyRegistry.getState().archetypes[plan.archetype]!;
        const { container } = render(<Component parts={parts} links={[]} narrow={narrow} preview={false} fresh={new Set()} />);
        for (const p of parts) expect(screen.getAllByText(p.label), p.id).toHaveLength(1);
        expect(container.querySelector("img, table")).toBeNull();
      });
});
