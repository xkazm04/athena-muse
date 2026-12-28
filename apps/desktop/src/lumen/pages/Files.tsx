// The files of the project on the stage: the chip in its head, the panel it opens, and the whole window as the
// place to drop one. The panel stands over the page, so it opens the same on every stage of a project.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { FileItem, ReadGrant, SpaceSummary } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { useAppEvents } from "../../ui";
import { t } from "../locale/t";
import { Icon, useKeepFocus } from "../shell/parts";
import { closePop, togglePop, usePop } from "../shell/state";
import { Bring } from "./Bring";
import "./bring.css";
import { bring, bringAll, filesOf, leaveOut, useBringing } from "./bringing";
import { FileText } from "./FileText";

export function FilesChip() {
  const open = usePop((s) => s.open === "files");
  return (
    <span className="lm-popwrap">
      <button
        type="button"
        className="lm-chip"
        aria-expanded={open}
        aria-label={t("bring.chip")}
        title={t("bring.chip.title")}
        onClick={() => {
          useBringing.setState({ open: null });
          togglePop("files");
        }}
      >
        <span className="lm-br-icon" aria-hidden="true">
          {Icon.file}
        </span>
        <span className="lm-br-word">{t("bring.chip")}</span>
      </button>
    </span>
  );
}

/** What cards were signed for here, each of which can be taken back; nothing is shown while there is none. */
function Agreed({ space, beat }: { space: string; beat: number }) {
  const [reads, setReads] = useState<ReadGrant[]>([]);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    // not read: nothing is claimed about it, and the files above say their own
    void Promise.resolve(api.spaceReads(space)).then((all) => live && setReads(all ?? []), () => undefined);
    return () => {
      live = false;
    };
  }, [space, beat]);
  const signed = reads.filter((r) => r.state === "signed");
  if (!signed.length && !problem) return null;
  return (
    <section className="lm-br-agreed" aria-label={t("bring.reads")}>
      <h5>{t("bring.reads")}</h5>
      <ul className="lm-br-lines">
        {signed.map((r) => (
          <li key={`${r.kind} ${r.ref}`} className="lm-br-line">
            <p className="lm-br-name">
              <b>{r.kind === "picture" ? t("bring.reads.picture", { name: r.label }) : <bdi>{r.label}</bdi>}</b>
              <button
                type="button"
                className="lm-link"
                aria-label={t("bring.reads.back.label", { name: r.label })}
                onClick={() => void api.takeBackRead(space, r.kind, r.ref).then(setReads, (e: unknown) => setProblem(reasonOf(e, t("bring.reads.refused"))))}
              >
                {t("bring.reads.back")}
              </button>
            </p>
          </li>
        ))}
      </ul>
      {problem ? (
        <p className="lm-br-why" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

function Panel({ space }: { space: SpaceSummary }) {
  const id = space.id;
  const { coming, leaving, open, rev } = useBringing();
  const [files, setFiles] = useState<FileItem[] | null>(null);
  const [beat, setBeat] = useState(0);
  const [problem, setProblem] = useState("");
  const ref = useRef<HTMLElement>(null);
  useKeepFocus(ref, true);
  const load = useCallback(async () => {
    try {
      setFiles(await api.spaceFiles(id));
      setProblem("");
    } catch (e) {
      setProblem(reasonOf(e, t("bring.problem")));
    }
  }, [id]);
  useEffect(() => void load(), [load, rev]);
  useAppEvents((e) => {
    if (e.type === "resync" || (e.type === "space_changed" && e.space_id === id)) void load();
    if (e.type === "resync" || e.type === "card_resolved" || e.type === "space_changed") setBeat((n) => n + 1);
  });
  // an answer that is one file takes its line's place at once
  const put = (asked: Promise<FileItem>) =>
    void asked.then(
      (f) => {
        setProblem("");
        setFiles((all) => all?.map((x) => (x.id === f.id ? f : x)) ?? null);
      },
      (e: unknown) => setProblem(reasonOf(e, t("bring.problem"))),
    );
  const shown = open ? files?.find((f) => f.id === open.file) : undefined;
  const title = open ? (shown?.name ?? t("bring.chip")) : t("bring.title");
  return (
    <section ref={ref} className="lm-br-panel" role="dialog" aria-label={title} data-lm-pop="files" tabIndex={-1}>
      <header>
        {open ? (
          <button type="button" className="lm-btn" onClick={() => useBringing.setState({ open: null })}>
            {t("bring.back")}
          </button>
        ) : null}
        <h4 dir="auto">{title}</h4>
        <button type="button" className="lm-x" aria-label={t("pop.close")} onClick={closePop}>
          {Icon.x}
        </button>
      </header>
      <div key={open?.file ?? ""} className="lm-br-body">
        {problem ? (
          <div className="lm-problem" role="alert">
            <p>{problem}</p>
            <button type="button" className="lm-btn" onClick={() => void load()}>
              {t("panel.retry")}
            </button>
          </div>
        ) : null}
        {open ? (
          <FileText key={`${open.file} ${open.at ?? ""}`} space={id} file={open.file} at={open.at} />
        ) : files ? (
          <>
            <Bring
              files={files}
              coming={coming.filter((c) => c.space === id)}
              leaving={leaving}
              closed={space.phase === "closed"}
              onBring={(file) => bring(id, file)}
              onOpen={(f) => useBringing.setState({ open: { file: f.id } })}
              onLeaveOut={(f) => leaveOut(id, f)}
              onRead={(f) => put(api.readFileAgain(id, f.id))}
              onDays={(f, order) => put(api.setFileDays(id, f.id, order))}
            />
            <Agreed space={id} beat={beat} />
          </>
        ) : problem ? null : (
          <p className="lm-wait" role="status">
            {t("bring.text.reading")}
          </p>
        )}
      </div>
    </section>
  );
}

/** True for what comes from outside: a picture of the page dragged inside the window has text beside it. */
const holdsFiles = (d: DataTransfer | null) => !!d && Array.from(d.types).includes("Files");

/** The window as the place to drop or paste a file, and the panel. A file dropped where no project stands does
 *  nothing: without this the window would leave the app and show the file instead. */
export function Files({ project }: { project: SpaceSummary | null }) {
  const open = usePop((s) => s.open === "files");
  const [over, setOver] = useState(false);
  const into = project && project.phase !== "closed" ? project.id : null;
  useEffect(() => {
    let left: ReturnType<typeof setTimeout> | undefined;
    const drag = (e: DragEvent) => {
      if (!holdsFiles(e.dataTransfer) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = into ? "copy" : "none";
      setOver(!!into);
      // it is said again several times a second while a file is held over the window
      clearTimeout(left);
      left = setTimeout(() => setOver(false), 400);
    };
    const drop = (e: DragEvent) => {
      clearTimeout(left);
      setOver(false);
      if (!holdsFiles(e.dataTransfer) || e.defaultPrevented) return;
      e.preventDefault();
      const got = into && e.dataTransfer ? filesOf(e.dataTransfer) : null;
      if (into && got) void bringAll(into, got.files, got.folders);
    };
    const paste = (e: ClipboardEvent) => {
      const data = e.clipboardData;
      // cells copied from a table come as words and as a picture of them: the words are what was meant
      if (!into || !data || e.defaultPrevented || !holdsFiles(data) || data.types.includes("text/plain")) return;
      e.preventDefault();
      const got = filesOf(data);
      void bringAll(into, got.files, got.folders);
    };
    window.addEventListener("dragenter", drag);
    window.addEventListener("dragover", drag);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      clearTimeout(left);
      window.removeEventListener("dragenter", drag);
      window.removeEventListener("dragover", drag);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [into]);
  return (
    <>
      {over && project ? (
        <div className="lm-br-over" role="status">
          <p>{t("bring.over", { name: project.name })}</p>
        </div>
      ) : null}
      {open && project ? <Panel key={project.id} space={project} /> : null}
    </>
  );
}
