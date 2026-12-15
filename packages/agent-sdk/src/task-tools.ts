import {
  agentTaskToolSpecs,
  TASK_SERVER_NAME,
  TASK_TOOL_PREFIX,
  type TaskToolContext,
  taskServerInstructions,
} from "@redwidow/core";
import { createSpecTools, type ResolveParent } from "./docker-tools.js";
import type { Toolset } from "./toolset.js";

/**
 * Toolset `task` (ADR 0058) : `create` pour le moteur du chat principal, `graph_add` et
 * `graph_update` pour le moteur d'une task. Le contexte vient de `resolveTaskToolContext` : un
 * moteur qui n'en a pas n'ajoute pas ce toolset.
 */
export function taskToolset(context: TaskToolContext): Toolset {
  return {
    name: TASK_SERVER_NAME,
    instructions: taskServerInstructions(context),
    create: ({ recorder, resolveCall }) => {
      const resolveParent: ResolveParent = (name, args, extra) =>
        resolveCall(`${TASK_TOOL_PREFIX}${name}`, args, extra);
      return createSpecTools(agentTaskToolSpecs(context, recorder), resolveParent);
    },
  };
}
