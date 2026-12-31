import { t } from "../locale/t";
import "../notices/notices.css";

/** A program's output: shown as text, in its own direction, never as Athena's words. */
export function LastWords({ words }: { words: string }) {
  if (!words) return null;
  return (
    <span className="lm-service__words">
      {t("service.lastWords")} <bdi dir="ltr">{words}</bdi>
    </span>
  );
}
