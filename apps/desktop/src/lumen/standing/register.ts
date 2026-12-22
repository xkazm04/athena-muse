// What standing projects add to the shell: how their site's trust card reads on the sheet.

import { registerCard } from "../shell/registry";
import { describeTrustCard } from "./card";

/** Registers the trust card's describer; answers the function that takes it back. */
export function registerStanding(): () => void {
  return registerCard("site_trust", describeTrustCard);
}
