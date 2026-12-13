import * as Effect from "effect/Effect";
import * as PlaneApi from "./PlaneApi.ts";
import * as PlaneIssueTracker from "./PlaneIssueTracker.ts";

export const make = Effect.map(PlaneApi.make, PlaneIssueTracker.make);
