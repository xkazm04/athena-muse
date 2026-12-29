// The sentence that says why somebody else stands where one was chosen (ADR 0192): on her page and in Settings. It
// is there only while it is true, and goes by itself when she is back.

import type { AthenaForm } from "../../lib/contract";
import { useLocale } from "../locale/t";
import { useStand, whyNot } from "./known";

export function WhyNot({ form }: { form: AthenaForm }) {
  const stand = useStand(form);
  useLocale();
  const why = whyNot(form, stand);
  return why ? (
    <p className="lm-her-why" role="status">
      {why}
    </p>
  ) : null;
}
