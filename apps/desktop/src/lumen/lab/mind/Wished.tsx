// What a wish did, in the line under the map, and the way on for words that were meant for Athena after all.

import { t } from "../../locale/t";
import { Said } from "../Foot";
import { say } from "../store";
import { HerVoice } from "./Led";
import { useWished } from "./obey";

export function Wished() {
  const line = useWished((s) => s.line);
  if (!line) return null;
  const { words, said } = line;
  return (
    <span className="lm-lab-note" data-wished="">
      <span role="status">
        <Said text={said} />
      </span>
      {words ? (
        <button type="button" className="lm-link" title={words} onClick={() => void say(words)}>
          {t("lab.wish.hers")}
        </button>
      ) : null}
      <HerVoice />
    </span>
  );
}
