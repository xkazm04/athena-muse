// The twins' invented example in wire shape: what the daemon answered for the list, each twin, one moment of
// the setup and the twin once live. Generated into twins.ts by scripts/twin_fixture.py, which drives the
// daemon itself (scripted engine, fake Gmail and Notion) and checks every object against athena.contracts,
// so a test draws exactly what the routes answer. Only what a test draws is written. Invented data.

import type { TwinDetail, TwinPage, TwinPreview } from "../../../lib/contract";

export interface TwinFixture {
  invented: string;
  /** `GET /twins` as the Partnerships setup ends: one live, one paused, one being set up. */
  page: TwinPage;
  /** `GET /twins/{id}` for the twins made before this example began. */
  details: Record<string, TwinDetail>;
  setup: {
    twinId: string;
    /** `GET /twins/{id}` in the middle of the setup: she asks, and offers suggestions. */
    asking: TwinDetail;
    /** `POST /twins/{id}/golive`: the twin as issued. */
    golive: TwinDetail;
  };
  /** `GET /twins/{id}/preview` of it once it is live (its second: what changed shows). */
  preview: TwinPreview;
}
