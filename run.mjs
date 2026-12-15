import { register } from "node:module"; import { pathToFileURL } from "node:url";
register("./hooks.mjs", pathToFileURL("./").href); await import("./rfx-test.mjs");
