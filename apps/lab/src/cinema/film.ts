import type { FlowBrief, Writer } from "../flow/brief.ts";
import type { Treatment } from "../flow/draft.ts";
import type { Story } from "./story.ts";

export type Film = { take: Treatment } & (
  | { kind: "gemini"; clip: Blob }
  | { kind: "studio"; story: Story; clip?: Blob }
);
export type Studio = Film["kind"];

export interface Print {
  frames: number;
  still?: ImageData;
}

export interface Screening {
  kind: Studio;
  brief: FlowBrief;
  writer: Writer | null;
  frames: number;
  stills: ImageData[];
  started?: number;
  film?: Film;
  replay?: boolean;
}
