import {
  activeProject,
  CodedError,
  lookupContainer,
  type ProjectFile,
  parseMentions,
  promptForTargets,
} from "@redwidow/core";

/** Une mention propose une liaison humaine ; elle ne donne jamais une permission. */
export function unlinkedContainerMentions(
  text: string,
  rows: readonly { name: string }[],
  allowed: readonly string[],
): string[] {
  return [
    ...new Set(
      parseMentions(promptForTargets(text)).flatMap((token) => {
        const name = lookupContainer(token, rows);
        return name && !allowed.includes(name) ? [name] : [];
      }),
    ),
  ];
}

/** Parcours partagé par le cockpit et la carte du chat : le projet actif ne doit pas changer pendant la liaison. */
export async function linkContainerToProject<T>(
  name: string,
  deps: {
    expectedProjectId?: string;
    read(): Promise<ProjectFile | null>;
    prepareRuntime(name: string): Promise<void>;
    link(name: string, projectId: string): Promise<T>;
  },
): Promise<T> {
  const file = await deps.read();
  const before = file && activeProject(file);
  if (!before || (deps.expectedProjectId !== undefined && before.id !== deps.expectedProjectId))
    throw new CodedError("project.absent");
  await deps.prepareRuntime(name);
  const freshFile = await deps.read();
  const fresh = freshFile && activeProject(freshFile);
  if (!fresh || fresh.id !== before.id || fresh.workspace !== before.workspace)
    throw new CodedError("project.absent");
  const result = await deps.link(name, before.id);
  const afterFile = await deps.read();
  const after = afterFile && activeProject(afterFile);
  if (!after || after.id !== before.id || after.workspace !== before.workspace)
    throw new CodedError("project.absent");
  return result;
}
