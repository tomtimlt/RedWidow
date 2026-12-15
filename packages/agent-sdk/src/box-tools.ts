import {
  BOX_SERVER_INSTRUCTIONS,
  BOX_SERVER_NAME,
  BOX_TOOL_PREFIX,
  boxToolSpecs,
  createDockerClient,
  type ExegolTargets,
} from "@redwidow/core";
import { createSpecTools, type ResolveParent } from "./docker-tools.js";
import type { Toolset } from "./toolset.js";

export interface BoxToolsetOptions {
  targets: ExegolTargets;
  binary?: string;
  argsPrefix?: readonly string[];
}

/** Toolset `box` : `send_file`, seule porte d'entrée de données du projet dans une boîte (ADR 0055). */
export function boxToolset(options: BoxToolsetOptions): Toolset {
  return {
    name: BOX_SERVER_NAME,
    instructions: BOX_SERVER_INSTRUCTIONS,
    create: ({ recorder, resolveCall }) => {
      const resolveParent: ResolveParent = (name, args, extra) =>
        resolveCall(`${BOX_TOOL_PREFIX}${name}`, args, extra);
      const docker = createDockerClient({
        recorder,
        ...(options.binary && { binary: options.binary }),
        ...(options.argsPrefix && { argsPrefix: options.argsPrefix }),
      });
      return createSpecTools(boxToolSpecs(docker, options.targets), resolveParent);
    },
  };
}
