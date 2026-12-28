// What a version changed, and how it was: read where the person stands (the project's panel, or the sheet),
// and changing nothing. `version` is a version's id, `own` for what is not in one yet, or a piece's run.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { ChangedLines, FileChange, VersionChanges, VersionFile, VersionFileText, VersionLook } from "../../lib/contract";
import { t } from "../locale/t";
import { useRead } from "../places/load";
import { STILL_HEIGHT, STILL_WIDTH, stillOf } from "./still";

function Place({ at, was, now }: ChangedLines) {
  const side = (label: string, lines: string[], key: "was" | "now") =>
    lines.length ? (
      <div className="ow-side" data-side={key}>
        <small>{label}</small>
        <pre dir="auto" tabIndex={0} aria-label={label}>
          {lines.join("\n")}
        </pre>
      </div>
    ) : null;
  return (
    <div className="ow-place">
      <small>{t("openwork.versions.at", { n: at })}</small>
      {side(t("openwork.versions.was"), was, "was")}
      {side(t("openwork.versions.is"), now, "now")}
    </div>
  );
}

const Changed = ({ file }: { file: FileChange }) => (
  <li>
    <div className="ow-run__head">
      <bdi dir="ltr" className="ow-code">
        {file.path}
      </bdi>
      <span className="ow-status">{t(`openwork.versions.how.${file.how}`)}</span>
    </div>
    {file.unshown ? <p className="ow-meta">{t(`openwork.versions.unshown.${file.unshown}`)}</p> : null}
    {file.parts.map((part, i) => (
      <Place key={i} {...part} />
    ))}
  </li>
);

export function WhatChanged({ space, version }: { space: string; version: string }) {
  const [load] = useRead<VersionChanges>(() => api.versionChanges(space, version), `changes:${space}:${version}`, t("openwork.versions.problem"));
  if (load.state !== "ready") return <Reading load={load} />;
  const { files, more } = load.data;
  return (
    <div className="ow-stack">
      {files.length ? (
        <ul className="ow-runs">
          {files.map((f) => (
            <Changed key={f.path} file={f} />
          ))}
        </ul>
      ) : (
        <p className="ow-none">{t("openwork.versions.empty")}</p>
      )}
      {more ? <p className="ow-meta">{t("openwork.versions.moreFiles", { n: more })}</p> : null}
    </div>
  );
}

const Reading = ({ load }: { load: { state: "reading" } | { state: "problem"; reason: string } }) =>
  load.state === "problem" ? (
    <p className="ow-warn" role="alert" dir="auto">
      {load.reason}
    </p>
  ) : (
    <p className="ow-none" role="status">
      {t("openwork.versions.reading")}
    </p>
  );

/** The files of a version, one of them open: the page it starts from, when it has one. */
export function HowItWas({ space, version, piece = false }: { space: string; version: string; piece?: boolean }) {
  const [load] = useRead<VersionLook>(() => api.versionLook(space, version), `look:${space}:${version}`, t("openwork.versions.problem"));
  const [picked, setPicked] = useState<string | null>(null);
  if (load.state !== "ready") return <Reading load={load} />;
  const { files, more } = load.data;
  const file = files.find((f) => f.path === picked) ?? files[0];
  return (
    <div className="ow-stack">
      <p className="ow-meta">{t(piece ? "openwork.versions.lookingPiece" : "openwork.versions.looking")}</p>
      {file ? (
        <>
          <label className="ow-field">
            <span>{t("openwork.versions.files")}</span>
            <select className="lm-pl-input" dir="ltr" value={file.path} onChange={(e) => setPicked(e.target.value)}>
              {files.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                </option>
              ))}
            </select>
          </label>
          <OneFile key={file.path} space={space} version={version} file={file} files={files} />
          {more ? <p className="ow-meta">{t("openwork.versions.cut")}</p> : null}
        </>
      ) : (
        <p className="ow-none">{t("openwork.versions.noFiles")}</p>
      )}
    </div>
  );
}

function OneFile({ space, version, file, files }: { space: string; version: string; file: VersionFile; files: VersionFile[] }) {
  const read = (path: string) => api.versionFile(space, version, path);
  const [load] = useRead<VersionFileText>(() => read(file.path), `file:${space}:${version}:${file.path}`, t("openwork.versions.problem"));
  const [still, setStill] = useState<string | null>(null);
  const [asText, setAsText] = useState(file.kind !== "page");
  const text = load.state === "ready" ? load.data.text : undefined;
  useEffect(() => {
    if (file.kind !== "page" || text === undefined) return;
    let live = true;
    stillOf(file.path, text, files, read).then(
      (src) => live && setStill(src),
      () => live && setAsText(true),
    );
    return () => {
      live = false;
    };
    // the key of this component names the file; its words are read once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  if (load.state !== "ready") return <Reading load={load} />;
  if (load.data.data) return <img className="ow-still" src={load.data.data} alt={file.path} />;
  if (text === undefined) return <p className="ow-none">{t(file.kind === "other" ? "openwork.versions.noShow" : "openwork.versions.unshown.no_text")}</p>;
  return (
    <>
      {file.kind === "page" ? (
        <button type="button" className="ow-mini" onClick={() => setAsText(!asText)}>
          {t(asText ? "openwork.versions.asPage" : "openwork.versions.asText")}
        </button>
      ) : null}
      {asText ? (
        <pre className="ow-text" dir="auto" tabIndex={0} aria-label={file.path}>
          {text}
        </pre>
      ) : still ? (
        <>
          <img className="ow-still" src={still} width={STILL_WIDTH} height={STILL_HEIGHT} alt={file.path} onError={() => setAsText(true)} />
          <p className="ow-meta">{t("openwork.versions.picture")}</p>
        </>
      ) : (
        <p className="ow-none" role="status">
          {t("openwork.versions.reading")}
        </p>
      )}
      {load.data.cut ? <p className="ow-meta">{t("openwork.versions.cut")}</p> : null}
    </>
  );
}
