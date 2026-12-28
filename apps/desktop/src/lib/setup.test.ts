import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./daemon";
import { openSetup, setupConversation, SETUP_SPACE, type SetupOpened } from "./setup";

vi.mock("./daemon", async (importOriginal) => ({ ...(await importOriginal<typeof import("./daemon")>()), request: vi.fn() }));

const asked = vi.mocked(request);
const opened: SetupOpened = { ok: true, space_id: SETUP_SPACE, phase: "installing", opened_at: "2026-11-01T10:00:00+00:00" };

beforeEach(() => asked.mockReset());

describe("openSetup", () => {
  it("posts to /devices/setup and takes the conversation it names", async () => {
    asked.mockResolvedValueOnce(opened);
    await expect(openSetup()).resolves.toEqual(opened);
    expect(asked).toHaveBeenCalledWith("POST", "/devices/setup");
  });

  it("refuses an answer that is not the setup conversation", async () => {
    asked.mockResolvedValueOnce({ ...opened, space_id: "spc_1" });
    await expect(openSetup()).rejects.toThrow("not the setup conversation");
  });

  it("reads the conversation back from its own route", async () => {
    asked.mockResolvedValueOnce({ turns: [] });
    await expect(setupConversation()).resolves.toEqual([]);
    expect(asked).toHaveBeenCalledWith("GET", "/devices/setup/conversation");
  });
});
