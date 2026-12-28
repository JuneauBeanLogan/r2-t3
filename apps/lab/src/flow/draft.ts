import type { FlowBrief, Writer } from "./brief.ts";

// A draft survives closing the projector, but never enters shelf storage,
// a URL, the activity log, or a T3 conversation.
export interface Draft {
  brief: FlowBrief;
  writer: Writer | null;
  reviewing: boolean;
  result?: Treatment;
}

export interface Treatment {
  text: string;
  source: FlowBrief;
  writer: Writer | null;
  camera?: string;
  originalCamera?: string;
  recovered?: boolean;
  edited?: boolean;
  clip?: Blob;
  renderUnconfirmed?: boolean;
}

export const blank: Draft = {
  brief: { idea: "", aspect: "9:16", style: "auto" },
  writer: __R2_FLOW__.writer,
  reviewing: false,
};
