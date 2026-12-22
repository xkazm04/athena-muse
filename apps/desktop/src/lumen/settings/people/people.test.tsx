import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { BundleAnswer, Envelope, InviteAnswer, InviteItem, MembersAnswer, OfferItem, PersonSync, SelfView, SharedProject, SpaceSummary, SyncState } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { saveFile } from "../parts";
import { BUNDLE_MAGIC, toB64url } from "./files";
import { resetPeople, usePeopleItem } from "./item";

vi.mock("../../../lib/api");
vi.mock("../parts", async (importOriginal) => ({ ...(await importOriginal<typeof import("../parts")>()), saveFile: vi.fn() }));

const me: SelfView = { fp: "me0fp1234567890", code: "K7Q2-M4X9-RT3B", pub: "pub", name: "" };
const envelope: Envelope = { v: 1, id: "env_1", type: "invite", share_id: "shr_1", author_fp: "owner", seq: 1, created: "2026-12-22T09:00:00Z", digest: "d1", body: {}, sig: "SIGNATURE-NEVER-SHOWN" };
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

const share = (more: Partial<SharedProject> = {}): SharedProject => ({
  share_id: "shr_9",
  space_id: "spc_1",
  name: "Garden",
  owner: true,
  owner_name: "Robin",
  role: "contributor",
  state: "active",
  closed: false,
  people: [],
  missing_files: [],
  ...more,
});
const person = (name: string, state: SyncState, waiting = 0, files = 0): PersonSync => ({
  fp: `${name.toLowerCase()}fp00000000`,
  name,
  role: "viewer",
  state,
  waiting,
  files_waiting: files,
});
const bundle = (more: Partial<BundleAnswer> = {}): BundleAnswer => ({ envelopes: 0, skipped: 0, held: 0, files: 0, refused: [], ...more });
/** A bundle file as the daemon writes it: the magic line, then sealed bytes no one here opens. */
const sealed = new Uint8Array([...new TextEncoder().encode(`${BUNDLE_MAGIC}2\n`), 0, 0, 0, 2, 255, 0]);

/** The chosen file, handed to the hidden input. */
async function choose(file: File) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  await act(async () => void fireEvent.change(input, { target: { files: [file] } }));
}
/** The row of the list whose words include `text`. */
const rowOf = (text: string) => screen.getByText(text).closest("li")!;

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
  vi.mocked(api.peopleProjects).mockResolvedValue([]);
  vi.mocked(api.peopleInvites).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the people item", () => {
  it("reads the offers and the shares on the overview, never this computer's code", async () => {
    await show("glance");
    await waitFor(() => expect(state()).toBe("empty"));
    expect(api.peopleOffers).toHaveBeenCalled();
    expect(api.peopleProjects).toHaveBeenCalled();
    expect(api.peopleSelf).not.toHaveBeenCalled();
    expect(api.peopleInvites).not.toHaveBeenCalled();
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

  it("counts the shares the daemon lists, not the ones this computer is out of", async () => {
    vi.mocked(api.peopleProjects).mockResolvedValue([share(), share({ share_id: "shr_2", name: "Choir", owner: false, state: "left" })]);
    await show("glance");
    await waitFor(() => expect(screen.getByText("1 shared project")).toBeTruthy());
    expect(screen.getByTestId("word").textContent).toBe("Shared");
  });

  it("shows this person's code and fingerprint on the page, and the empty parts", async () => {
    await show();
    await waitFor(() => expect(screen.getByText(me.code)).toBeTruthy());
    expect(screen.getByText(me.fp)).toBeTruthy();
    expect(screen.getByText("No invitation yet.")).toBeTruthy();
    expect(screen.getByText("None yet.")).toBeTruthy();
    expect(screen.getByText("Nobody else has a copy to keep in step yet.")).toBeTruthy();
    expect(screen.getByText(/There is no project to share yet/)).toBeTruthy();
  });

  it("reads an invitation file as an offer, and says yes with a name after the code", async () => {
    vi.mocked(api.peopleOffers).mockResolvedValueOnce([]).mockResolvedValue([offer]);
    vi.mocked(api.importOffer).mockResolvedValue(offer);
    vi.mocked(api.acceptOffer).mockResolvedValue({ ok: true });
    await show();
    await waitFor(() => expect(screen.getByText("No invitation yet.")).toBeTruthy());
    await choose(new File([JSON.stringify(envelope)], "invitation.json", { type: "application/json" }));
    await waitFor(() => expect(api.importOffer).toHaveBeenCalledWith(envelope));
    await waitFor(() => expect(screen.getByText(/Invitation read/)).toBeTruthy());
    expect(document.body.textContent).not.toContain(envelope.sig);

    const row = rowOf("Allotment");
    await act(async () => void fireEvent.click(within(row).getByText("Say yes")));
    expect(within(row).getByText(/read the owner's code aloud with them: AB12-CD34-EF56/)).toBeTruthy();
    fireEvent.change(within(row).getByLabelText(/The name the people in it/), { target: { value: "Robin" } });
    await act(async () => void fireEvent.submit(row.querySelector("form")!));
    await waitFor(() => expect(api.acceptOffer).toHaveBeenCalledWith("inv_1", "Robin"));
    await waitFor(() => expect(screen.getByText(/You said yes. It reaches Dana directly/)).toBeTruthy());
  });

  it("refuses a file that is not a bundle or an invitation, without asking the daemon", async () => {
    await show();
    await choose(new File([JSON.stringify({ ...envelope, type: "record" })], "x.json"));
    await waitFor(() => expect(screen.getByText(/That file is not a bundle or an invitation/)).toBeTruthy());
    expect(api.importOffer).not.toHaveBeenCalled();
    expect(api.importPeopleBundle).not.toHaveBeenCalled();
  });

  it("hands a sealed bundle to the daemon, and says what was read, held, whole and refused", async () => {
    vi.mocked(api.importPeopleBundle).mockResolvedValue(
      bundle({ envelopes: 3, skipped: 1, held: 2, files: 1, refused: [{ ok: false, error: "expired", reason: "That invitation ran out." }] }),
    );
    await show();
    await choose(new File([sealed], "athena-people.bundle"));
    await waitFor(() => expect(api.importPeopleBundle).toHaveBeenCalledWith(toB64url(sealed)));
    await waitFor(() => expect(screen.getByText("3 read, 1 already here, 1 refused.")).toBeTruthy());
    expect(screen.getByText("2 changes are kept until an earlier bundle arrives.")).toBeTruthy();
    expect(screen.getByText("1 file arrived whole.")).toBeTruthy();
    expect(screen.getByText("That invitation ran out.")).toBeTruthy();
  });

  it("shares a project, then invites a person and saves the invitation file", async () => {
    useMain.setState({ spaces: [garden] });
    vi.mocked(api.shareProject).mockResolvedValue({ share_id: "shr_9" });
    const made: InviteAnswer = { invite_id: "inv_9", share_id: "shr_9", expires: "2999-01-01T00:00:00Z", envelope: { ...envelope, share_id: "shr_9" } };
    vi.mocked(api.invitePerson).mockResolvedValue(made);
    await show();
    await waitFor(() => expect(screen.getByText(/Share a project first/)).toBeTruthy());
    vi.mocked(api.peopleProjects).mockResolvedValue([share()]);
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "spc_1" } });
    const name = screen.getAllByLabelText("The name the people in it will know you by")[0]!;
    fireEvent.change(name, { target: { value: "Robin" } });
    await act(async () => void fireEvent.click(screen.getByText("Share it")));
    await waitFor(() => expect(api.shareProject).toHaveBeenCalledWith("spc_1", "Robin"));
    await waitFor(() => expect(screen.getByText("Garden is ready to invite people into.")).toBeTruthy());

    vi.mocked(api.peopleInvites).mockResolvedValue([{ invite_id: "inv_9", share_id: "shr_9", role: "contributor", expires: made.expires, created: "2026-12-22T09:00:00Z" }]);
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: /Contributor/ })));
    await act(async () => void fireEvent.click(screen.getByText("Make the invitation and save the file")));
    await waitFor(() => expect(api.invitePerson).toHaveBeenCalledWith({ share_id: "shr_9", role: "contributor", days: 7 }));
    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    const [fileName, data] = vi.mocked(saveFile).mock.calls[0]!;
    expect(fileName).toMatch(/^athena-invitation-garden-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(String(data))).toEqual(made.envelope);
    expect(screen.getByText(/Invitation saved/)).toBeTruthy();
    expect(document.body.textContent).not.toContain(envelope.sig);
    await waitFor(() => expect(screen.getByText("Withdraw")).toBeTruthy());
  });

  it("lists the shares and unused invitations the daemon has, whichever window made them, and withdraws one", async () => {
    const open: InviteItem = { invite_id: "inv_3", share_id: "shr_9", role: "viewer", expires: "2999-01-01T00:00:00Z", created: "2026-12-22T09:00:00Z" };
    vi.mocked(api.peopleProjects).mockResolvedValue([share(), share({ share_id: "shr_2", name: "Choir", owner: false, owner_name: "Dana", closed: true })]);
    vi.mocked(api.peopleInvites).mockResolvedValue([open]);
    vi.mocked(api.withdrawInvite).mockResolvedValue({ ok: true });
    await show();
    await waitFor(() => expect(screen.getByText("Choir")).toBeTruthy());
    const choir = rowOf("Choir");
    expect(within(choir).getByText("You joined")).toBeTruthy();
    expect(within(choir).getByText("Closed")).toBeTruthy();
    expect(within(choir).getByText("From Dana")).toBeTruthy();
    expect(within(choir).getByText("Leave this project")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Invitations nobody has used yet")).toBeTruthy());

    vi.mocked(api.peopleInvites).mockResolvedValue([]);
    await act(async () => void fireEvent.click(screen.getByText("Withdraw")));
    await act(async () => void fireEvent.click(screen.getByText("Withdraw it")));
    await waitFor(() => expect(api.withdrawInvite).toHaveBeenCalledWith("inv_3"));
    await waitFor(() => expect(screen.getByText("Withdrawn. That file no longer works.")).toBeTruthy());
    expect(screen.queryByText("Invitations nobody has used yet")).toBeNull();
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
  });

  it("removes a member after asking once, and says what they keep", async () => {
    vi.mocked(api.peopleProjects).mockResolvedValue([share()]);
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
    vi.mocked(api.peopleProjects).mockResolvedValue([share()]);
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

  it("says where each person's copy stands and how much is still to go", async () => {
    vi.mocked(api.peopleProjects).mockResolvedValue([
      share({
        people: [
          person("Ana", "up_to_date"),
          person("Ben", "waiting", 3, 1),
          person("Cal", "handed_over", 2),
          person("Dee", "unreachable", 1),
          person("Eve", "refused", 4),
          person("Fay", "never", 5),
        ],
      }),
    ]);
    await show();
    await waitFor(() => expect(screen.getByText("Ana")).toBeTruthy());
    const rows: [string, string, string, boolean][] = [
      ["Ana", "Up to date", "Nothing left to send.", false],
      ["Ben", "Waiting", "Still to go: 3 changes and 1 file", true],
      ["Cal", "Handed over", "Not confirmed by them yet: 2 changes", false],
      ["Dee", "Not reached", "Still to go: 1 change", true],
      ["Eve", "Refused", "Still to go: 4 changes", true],
      ["Fay", "Nothing exchanged yet", "Still to go: 5 changes", true],
    ];
    for (const [name, word, left, save] of rows) {
      const row = within(rowOf(name));
      expect(row.getByText(word)).toBeTruthy();
      expect(row.getByText("Garden")).toBeTruthy();
      expect(row.getByText(left)).toBeTruthy();
      expect(row.queryByText("Save a bundle for them") !== null).toBe(save);
    }
    expect(screen.getByText(/Refused means their Athena said no/)).toBeTruthy();
    // what a lost bundle held can be saved again for anyone
    await act(async () => void fireEvent.click(screen.getByRole("switch")));
    expect(screen.getAllByText("Save a bundle for them")).toHaveLength(6);
  });

  it("names the files still arriving and the ones that stay here, and follows nobody after leaving", async () => {
    vi.mocked(api.peopleProjects).mockResolvedValue([
      share({ missing_files: [{ name: "map.pdf", size: 2_500_000, here: 1_000_000 }], left_out: ["film.mov"] }),
      share({ share_id: "shr_2", name: "Choir", owner: false, state: "left", people: [person("Dana", "waiting", 4)] }),
      share({ share_id: "shr_3", name: "Allotment", owner: false, state: "removed", people: [person("Olga", "waiting", 4)] }),
    ]);
    await show();
    await waitFor(() => expect(screen.getByText("map.pdf: 1 MB of 2.5 MB")).toBeTruthy());
    expect(screen.getByText("These files stay on this computer, each over 2 GB: film.mov")).toBeTruthy();
    expect(within(rowOf("Choir")).getByText("You left")).toBeTruthy();
    expect(within(rowOf("Choir")).queryByText("Leave this project")).toBeNull();
    expect(within(rowOf("Allotment")).getByText("You were removed")).toBeTruthy();
    expect(screen.getByText("Nobody else has a copy to keep in step yet.")).toBeTruthy();
    expect(screen.queryByText("Dana")).toBeNull();
  });

  it("saves a bundle for one person or for everyone, and says what it holds and when more waits", async () => {
    vi.mocked(api.peopleProjects).mockResolvedValue([share({ people: [person("Ben", "waiting", 2, 1)] })]);
    const b64 = toB64url(sealed);
    vi.mocked(api.exportPeopleBundle).mockResolvedValue(bundle({ envelopes: 2, files: 1, bundle_b64: b64, more: true }));
    await show();
    await waitFor(() => expect(screen.getByText("Ben")).toBeTruthy());
    await act(async () => void fireEvent.click(screen.getByText("Save a bundle for them")));
    await waitFor(() => expect(api.exportPeopleBundle).toHaveBeenCalledWith({ to_fp: "benfp00000000" }));
    await waitFor(() => expect(screen.getByText("Bundle saved with 2 changes and 1 file; it counts as handed over.")).toBeTruthy());
    expect(screen.getByText(/More waits than one file holds/)).toBeTruthy();
    const [name, data, type] = vi.mocked(saveFile).mock.calls[0]!;
    expect(name).toMatch(/^athena-people-\d{4}-\d{2}-\d{2}-benfp000\.bundle$/);
    expect(data).toEqual(sealed);
    expect(type).toBe("application/octet-stream");

    // a bundle that only asks for what is missing is still a file to send
    vi.mocked(api.exportPeopleBundle).mockResolvedValue(bundle({ bundle_b64: b64 }));
    await act(async () => void fireEvent.click(screen.getByText("Save a bundle for everyone")));
    await waitFor(() => expect(api.exportPeopleBundle).toHaveBeenLastCalledWith({}));
    await waitFor(() => expect(screen.getByText(/It holds nothing new/)).toBeTruthy());
    expect(saveFile).toHaveBeenCalledTimes(2);

    vi.mocked(api.exportPeopleBundle).mockResolvedValue(bundle());
    await act(async () => void fireEvent.click(screen.getByText("Save a bundle for everyone")));
    await waitFor(() => expect(screen.getByText("Nothing waits to be sent.")).toBeTruthy());
    expect(saveFile).toHaveBeenCalledTimes(2);
  });
});
