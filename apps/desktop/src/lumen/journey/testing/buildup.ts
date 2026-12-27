// A build-up in the middle of its questions, and the keys its question listens to.

import { act } from "@testing-library/react";
import type { Answer, BuildUp, BuildUpPlan } from "../../../lib/contract";
import { kindKeysHandler } from "../registry";

export const buildup = (plan: BuildUpPlan, answers: Answer[] = []): BuildUp => ({
  id: "bld_t",
  sentence: plan.request,
  state: "asking",
  rev: 2,
  plan,
  answers,
  blueprint: { parts: [], links: [] },
  carry: [],
  engine: "claude_code",
  simulated: true,
  created: "2026-12-21T09:00:00Z",
  updated: "2026-12-21T09:00:00Z",
});

export const key = (k: string) => act(() => void kindKeysHandler()?.(new KeyboardEvent("keydown", { key: k })));
