import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Envelope, InviteAnswer, MembersAnswer, OfferItem, SelfView, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { saveFile } from "../parts";
import { BUNDLE_KIND, toB64url } from "./files";
import { resetPeople, usePeopleItem } from "./item";
import { useKnown } from "./known";

vi.mock("../../../lib/api");
vi.mock("../parts", async (importOriginal) => ({ ...(await importOriginal<typeof import("../parts")>()), saveFile: vi.fn() }));

const me: SelfView = { fp: "me0fp1234567890", code: "K7Q2-M4X9-RT3B", pub: "pub", name: "" };
const envelope: Envelope = { v: 1, id: "env_1", type: "invite", share_id: "shr_1", author_fp: "owner", seq: 1, created: "2026-12-22T09:00:00Z", body: {}, sig: "SIGNATURE-NEVER-SHOWN" };
const offer: OfferItem = {
  invite_id: "inv_1",
  share_id: "shr_1",
  project_name: "Allotment",
  role: "contributor",
  owner_name: "Dana",
  owner_code: "AB12-CD34-EF56",
  expires: "2999-01-01T00:00:00Z",
  state: "invited",
};
const garden = { id: "spc_1", name: "Garden" } as SpaceSummary;

function Harness({ level }: { level: "glance" | "detail" }) {
  const def = usePeopleItem();
  return (
    <div data-lumen="">
      <span data-testid="state">{def.state}</span>
      <span data-testid="word">{def.word}</span>
      {def.state === "error" ? (
        <p>
          {def.problem}
          <button type="button" onClick={def.retry}>
            retry
          </button>
        </p>
      ) : null}
      {def.state === "empty" ? <p>{def.empty}</p> : null}
      {level === "glance" ? def.glance : def.detail()}
    </div>
  );
}

async function show(level: "glance" | "detail" = "detail") {
  await act(async () => {
    render(<Harness level={level} />);
  });
}

const state = () => screen.getByTestId("state").textContent;

beforeEach(() => {
  localStorage.clear();
  setLocale("en");
  resetMain();
  useMain.setState({ spaces: [], waiting: [] });
  resetPeople();
  vi.mocked(api.peopleSelf).mockResolvedValue(me);
  vi.mocked(api.peopleOffers).mockResolvedValue([]);
  vi.mocked(api.peopleOutbox).mockResolvedValue({ items: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the people item", () => {
  it("reads only the offers on the overview, so opening Settings never mints a key", async () => {
    await show("glance");
    await waitFor(() => expect(state()).toBe("empty"));
    expect(api.peopleOffers).toHaveBeenCalled();
    expect(api.peopleSelf).not.toHaveBeenCalled();
    expect(screen.getByText(/Nothing is shared yet/)).toBeTruthy();
  });

  it("is reading until the daemon answers", async () => {
    vi.mocked(api.peopleOffers).mockReturnValue(new Promise(() => undefined));
    await show("glance");
    expect(state()).toBe("loading");
  });

  it("says why it could not be read, and reads again", async () => {
    vi.mocked(api.peopleOffers).mockRejectedValueOnce(new DaemonError(503, "space_busy", "Athena could not read the people."));
    await show("glance");
    await waitFor(() => expect(state()).toBe("error"));
    expect(screen.getByText("Athena could not read the people.")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByText("retry")));
    await waitFor(() => expect(state()).toBe("empty"));
  });

  it("asks for an answer while an invitation waits", async () => {
    vi.mocked(api.peopleOffers).mockResolvedValue([offer]);
    await show("glance");
    await waitFor(() => expect(screen.getByTestId("word").textContent).toBe("1 invitation"));
    expect(screen.getByText("1 invitation waits for your answer.")).toBeTruthy();
  });

  it("shows this person's code and fingerprint on the page, and the empty parts", async () => {
    await show();
    await waitFor(() => expect(screen.getByText(me.code)).toBeTruthy());
    expect(screen.getByText(me.fp)).toBeTruthy();
    expect(screen.getByText("No invitation yet.")).toBeTruthy();
    expect(screen.getByText("Nothing waits to be sent.")).toBeTruthy();
    expect(screen.getByText(/There is no project to share yet/)).toBeTruthy();
  });

  it("reads an invitation file as an offer, and says yes with a name after the code", async () => {
    vi.mocked(api.peopleOffers).mockResolvedValueOnce([]).mockResolvedValue([offer]);
    vi.mocked(api.importOffer).mockResolvedValue(offer);
    vi.mocked(api.acceptOffer).mockResolvedValue({ ok: true });
    await show();
    await waitFor(() => expect(screen.getByText("No invitation yet.")).toBeTruthy());
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([JSON.stringify(envelope)], "invitation.json", { type: "application/json" });
    await act(async () => void fireEvent.change(input, { target: { files: [file] } }));
    await waitFor(() => expect(api.importOffer).toHaveBeenCalledWith(envelope));
    await waitFor(() => expect(screen.getByText(/1 invitation read/)).toBeTruthy());
    expect(document.body.textContent).not.toContain(envelope.sig);

    const row = screen.getByText("Allotment").closest("li")!;
    await act(async () => void fireEvent.click(within(row).getByText("Say yes")));
    expect(within(row).getByText(/read the owner's code aloud with them: AB12-CD34-EF56/)).toBeTruthy();
    fireEvent.change(within(row).getByLabelText(/The name the people in it/), { target: { value: "Robin" } });
    await act(async () => void fireEvent.submit(row.querySelector("form")!));
    await waitFor(() => expect(api.acceptOffer).toHaveBeenCalledWith("inv_1", "Robin"));
    await waitFor(() => expect(screen.getByText(/You said yes. It reaches Dana directly/)).toBeTruthy());
    expect(useKnown.getState().shares).toEqual([{ share_id: "shr_1", project: "Allotment", mine: false }]);
  });

  it("refuses a file that is not a bundle or an invitation, without asking the daemon", async () => {
    await show();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => void fireEvent.change(input, { target: { files: [new File(["not json"], "x.txt")] } }));
    await waitFor(() => expect(screen.getByText(/That file is not a bundle or an invitation/)).toBeTruthy());
    expect(api.importOffer).not.toHaveBeenCalled();
    expect(api.importPeopleBundle).not.toHaveBeenCalled();
  });

  it("reads a bundle through the daemon and lists what it refused", async () => {
    vi.mocked(api.importPeopleBundle).mockResolvedValue({ envelopes: 3, skipped: 1, refused: [{ ok: false, error: "expired", reason: "That invitation ran out." }] });
    await show();
    const bytes = JSON.stringify({ kind: BUNDLE_KIND, v: 1, envelopes: [{ ...envelope, type: "record" }] });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => void fireEvent.change(input, { target: { files: [new File([bytes], "bundle.json")] } }));
    await waitFor(() => expect(api.importPeopleBundle).toHaveBeenCalledWith(toB64url(new TextEncoder().encode(bytes))));
    await waitFor(() => expect(screen.getByText("3 read, 1 already here, 1 refused.")).toBeTruthy());
    expect(screen.getByText("That invitation ran out.")).toBeTruthy();
  });

  it("shares a project, then invites a person and saves the invitation file", async () => {
    useMain.setState({ spaces: [garden] });
    vi.mocked(api.shareProject).mockResolvedValue({ share_id: "shr_9" });
    const made: InviteAnswer = { invite_id: "inv_9", share_id: "shr_9", expires: "2999-01-01T00:00:00Z", envelope: { ...envelope, share_id: "shr_9" } };
    vi.mocked(api.invitePerson).mockResolvedValue(made);
    await show();
    await waitFor(() => expect(screen.getByText(/Share a project first/)).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "spc_1" } });
    const name = screen.getAllByLabelText("The name the people in it will know you by")[0]!;
    fireEvent.change(name, { target: { value: "Robin" } });
    await act(async () => void fireEvent.click(screen.getByText("Share it")));
    await waitFor(() => expect(api.shareProject).toHaveBeenCalledWith("spc_1", "Robin"));
    await waitFor(() => expect(screen.getByText("Garden is ready to invite people into.")).toBeTruthy());

    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /Contributor/ })));
    await act(async () => void fireEvent.click(screen.getByText("Make the invitation and save the file")));
    await waitFor(() => expect(api.invitePerson).toHaveBeenCalledWith({ share_id: "shr_9", role: "contributor", days: 7 }));
    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    const [fileName, data] = vi.mocked(saveFile).mock.calls[0]!;
    expect(fileName).toMatch(/^athena-invitation-garden-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(String(data))).toEqual({ kind: BUNDLE_KIND, v: 1, envelopes: [made.envelope] });
    expect(screen.getByText(/Invitation saved/)).toBeTruthy();
    expect(document.body.textContent).not.toContain(envelope.sig);
    expect(useKnown.getState().invites).toEqual([{ invite_id: "inv_9", share_id: "shr_9", role: "contributor", expires: made.expires }]);
    expect(screen.getByText("Withdraw")).toBeTruthy();
  });

  it("shows a refusal beside the control that made it", async () => {
    useMain.setState({ spaces: [garden] });
    vi.mocked(api.shareProject).mockRejectedValue(new DaemonError(400, "bad_request", "Your name is 1 to 60 characters on one line."));
    await show();
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "spc_1" } });
    fireEvent.change(screen.getAllByLabelText("The name the people in it will know you by")[0]!, { target: { value: "Robin" } });
    await act(async () => void fireEvent.click(screen.getByText("Share it")));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Refused");
    expect(alert.textContent).toContain("Your name is 1 to 60 characters on one line.");
    expect(useKnown.getState().shares).toEqual([]);
  });

  it("removes a member after asking once, and says what they keep", async () => {
    localStorage.setItem("athena.lumen.people.shares", JSON.stringify([{ share_id: "shr_9", project: "Garden", mine: true }]));
    resetPeople();
    const members: MembersAnswer = {
      share_id: "shr_9",
      owner: true,
      members: [
        { fp: me.fp, name: "Robin", role: "contributor", state: "active", added: "2026-12-20T10:00:00Z" },
        { fp: "p2fp", name: "Sam", role: "viewer", state: "active", added: "2026-12-21T10:00:00Z" },
      ],
    };
    vi.mocked(api.peopleMembers).mockResolvedValue(members);
    vi.mocked(api.removeMember).mockResolvedValue({ fp: "p2fp", holds: { records: 3, files: 1, reports: 2 } });
    await show();
    await waitFor(() => expect(screen.getByText(me.code)).toBeTruthy());
    await act(async () => void fireEvent.click(screen.getByText("Show the people")));
    await waitFor(() => expect(screen.getByText("Sam")).toBeTruthy());
    expect(screen.getAllByText("Remove")).toHaveLength(1);
    await act(async () => void fireEvent.click(screen.getByText("Remove")));
    expect(api.removeMember).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByText("Remove them")));
    await waitFor(() => expect(api.removeMember).toHaveBeenCalledWith("shr_9", "p2fp"));
    await waitFor(() => expect(screen.getByText(/They keep what was handed over before: 3 records, 1 files and 2 report versions/)).toBeTruthy());
  });

  it("offers the admit card for a person waiting to be let in", async () => {
    localStorage.setItem("athena.lumen.people.shares", JSON.stringify([{ share_id: "shr_9", project: "Garden", mine: true }]));
    resetPeople();
    useMain.setState({
      waiting: [{ id: "card_7", space_id: "spc_1", action: "people_admit", label: "Let Sam in?", args: { share_id: "shr_9", fp: "p2fp" }, state: "waiting", created: "2026-12-22T09:00:00Z" } as never],
    });
    vi.mocked(api.peopleMembers).mockResolvedValue({
      share_id: "shr_9",
      owner: true,
      members: [{ fp: "p2fp", name: "Sam", role: "viewer", state: "pending", added: "2026-12-21T10:00:00Z" }],
    });
    await show();
    await waitFor(() => expect(screen.getByTestId("word").textContent).toBe("1 waits"));
    await act(async () => void fireEvent.click(screen.getByText("Show the people")));
    await waitFor(() => expect(screen.getByText("Read the code and let them in")).toBeTruthy());
  });

  it("saves a bundle of what waits, and says when more waits", async () => {
    vi.mocked(api.peopleOutbox).mockResolvedValue({
      items: [
        { envelope_id: "e1", to_fp: "p2fp00000000", type: "record", state: "waiting" },
        { envelope_id: "e2", to_fp: "p2fp00000000", type: "file", state: "unreachable" },
      ],
      too_large: ["scan.pdf"],
    });
    vi.mocked(api.exportPeopleBundle).mockResolvedValue({ envelopes: 2, skipped: 0, refused: [], bundle_b64: toB64url(new TextEncoder().encode("{}")), more: true });
    await show();
    await waitFor(() => expect(screen.getByText("1 waiting · 1 not reached yet · 0 delivered · 0 refused")).toBeTruthy());
    expect(screen.getByText(/scan.pdf/)).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByText("Save a bundle for everyone")));
    await waitFor(() => expect(api.exportPeopleBundle).toHaveBeenCalledWith({}));
    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    expect(screen.getByText("2 items saved; they count as handed over.")).toBeTruthy();
    expect(screen.getByText(/More waits than one file holds/)).toBeTruthy();
  });
});
