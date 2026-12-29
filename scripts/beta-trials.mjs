import { readFileSync } from "node:fs";
import { abba, trials } from "./beta-abba.mjs";

const [action, a, b, ...options] = process.argv.slice(2);
if (action === "plan" && options.length === 4) {
  console.log(JSON.stringify(trials(a, b, ...options), null, 2));
} else if (action === "report" && !options.length) {
  console.log(JSON.stringify(abba(a, b, JSON.parse(readFileSync(0, "utf8"))), null, 2));
} else {
  throw new Error("Use plan A B surface scenario device build, or report A B with JSON on stdin");
}
