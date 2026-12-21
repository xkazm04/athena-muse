import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BuildUp, FileItem, Question } from "../../lib/contract";
import { Face } from "./kinds/material";
import { namedFiles, usePictures } from "./files";

vi.mock("../../lib/api");

const file = (id: string, name: string, mime = "image/webp"): FileItem => ({
  id,
  space_id: "spc_eld",
  name,
  mime,
  size: 4,
  sha256: `sha_${id}`,
  origin: "person",
  created: "2026-12-21T09:00:00Z",
});

const question: Question = {
  id: "decide",
  module: "outcome",
  kind: "pick",
  ask: "What do you need from the three?",
  why: "A frame each.",
  suggest: ["pick"],
  because: "One reads best.",
  options: [
    { value: "pick", label: "Pick one" },
    { value: "rank", label: "Rank them" },
  ],
  material: {
    items: [
      { id: "grove", label: "Grovekeeper", file: "grovekeeper-simulated.webp" },
      { id: "ember", label: "Sunforged", file: "sunforged-simulated.webp" },
      { id: "tide", label: "Tideborn" },
    ],
  },
};

const buildup = (over: Partial<BuildUp> = {}): BuildUp => ({
  id: "bld_t",
  sentence: "Choose a guardian.",
  state: "asking",
  rev: 2,
  answers: [],
  blueprint: { parts: [], links: [] },
  carry: [],
  engine: "scripted",
  simulated: true,
  created: "2026-12-21T09:00:00Z",
  updated: "2026-12-21T09:00:00Z",
  ...over,
});

function Faces({ b, q }: { b: BuildUp; q: Question }) {
  const drawn = usePictures(b, q);
  return (
    <>
      {drawn.material!.items.map((i) => (
        <Face key={i.id} item={i} />
      ))}
    </>
  );
}

const own = URL.createObjectURL; // jsdom has none; each test lends one and takes it back
let made = 0;
beforeEach(() => {
  made = 0;
  URL.createObjectURL = () => `blob:pic-${++made}`;
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  URL.createObjectURL = own;
});

describe("a material's pictures (ADR 0098)", () => {
  it("names only the files the window does not already hold, once each", () => {
    const q = { ...question, material: { items: [...question.material!.items, { id: "x", label: "X", file: "data:image/png;base64,AA" }] } };
    expect(namedFiles(q)).toEqual(["grovekeeper-simulated.webp", "sunforged-simulated.webp"]);
  });

  it("shows the pictures the project being grown holds, and leaves the rest as plates", async () => {
    vi.mocked(api.spaceFiles).mockResolvedValue([
      file("fil_1", "grovekeeper-simulated.webp"),
      file("fil_2", "sunforged-simulated.webp", "application/pdf"),
    ]);
    vi.mocked(api.spaceFile).mockResolvedValue(new Blob(["RIFF"], { type: "image/webp" }));
    render(<Faces b={buildup({ grows: "spc_eld" })} q={question} />);
    const grove = await screen.findByRole("img", { name: "Grovekeeper" });
    expect(grove.getAttribute("src")).toMatch(/^blob:/);
    expect(vi.mocked(api.spaceFiles)).toHaveBeenCalledWith("spc_eld");
    expect(vi.mocked(api.spaceFile)).toHaveBeenCalledTimes(1); // a PDF is not a picture
    expect(vi.mocked(api.spaceFile).mock.calls[0]!.slice(0, 2)).toEqual(["spc_eld", "fil_1"]);
    expect(screen.queryByRole("img", { name: "Sunforged" })).toBeNull();
  });

  it("asks nothing for a build-up with no project, and stays plates when the daemon refuses", async () => {
    render(<Faces b={buildup()} q={question} />);
    expect(vi.mocked(api.spaceFiles)).not.toHaveBeenCalled();
    cleanup();
    vi.mocked(api.spaceFiles).mockRejectedValue(new Error("offline"));
    render(<Faces b={buildup({ space_id: "spc_other" })} q={question} />);
    await waitFor(() => expect(vi.mocked(api.spaceFiles)).toHaveBeenCalledWith("spc_other"));
    expect(screen.queryAllByRole("img")).toEqual([]);
  });
});
