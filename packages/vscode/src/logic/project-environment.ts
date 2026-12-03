import type { StoredProject } from "@redwidow/core";
import type { CockpitViewPayload } from "./cockpit.js";

export type ProjectEnvironmentStatus =
  | "unregistered"
  | "unlinked"
  | "docker-unavailable"
  | "missing"
  | "incompatible"
  | "stopped"
  | "ready"
  | "unknown";

export function projectEnvironmentStatus(
  project: Pick<StoredProject, "containers"> | null,
  view?: Pick<CockpitViewPayload, "docker" | "daemon" | "containers">,
): ProjectEnvironmentStatus {
  if (!project) return "unregistered";
  if (project.containers.length === 0) return "unlinked";
  if (!view) return "unknown";
  if (view.docker === "absent" || view.daemon === "unreachable") return "docker-unavailable";
  if (view.daemon !== "reachable") return "unknown";

  const linked = view.containers.filter((row) => project.containers.includes(row.name));
  if (linked.length === 0) return "missing";
  const running = linked.filter((row) => row.state === "running");
  if (running.some((row) => !row.compatible)) return "incompatible";
  if (running.length > 0) return "ready";
  return linked.some((row) => row.compatible) ? "stopped" : "incompatible";
}
