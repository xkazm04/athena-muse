import type { ComponentType } from "react";
import type { MessageKey } from "../../../../locale/en";

/** One way to show a section of Athena's page, to be compared with the others. It fills what it is put into. */
export interface Try {
  id: string;
  label: MessageKey;
  Component: ComponentType;
}
