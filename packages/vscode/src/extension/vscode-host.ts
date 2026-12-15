import * as vscode from "vscode";
import type { Host } from "../logic/host.js";

/**
 * Hôte VS Code (ADR 0054) : le contrat `Host` posé sur `SecretStorage`, `globalState`, la
 * configuration `redwidow.*` et les dialogues natifs. Seul fichier, avec `extension.ts`, à importer `vscode`.
 */
export function createVsCodeHost(
  context: vscode.ExtensionContext,
  postToView: (view: string, message: unknown) => boolean,
): Host {
  const config = () => vscode.workspace.getConfiguration("redwidow");
  return {
    secrets: {
      get: async (key) => context.secrets.get(key),
      store: async (key, value) => context.secrets.store(key, value),
      delete: async (key) => context.secrets.delete(key),
    },
    state: {
      get: <T>(key: string) => context.globalState.get<T>(key),
      update: async (key, value) => context.globalState.update(key, value),
    },
    settings: {
      get: <T>(key: string) => config().get<T>(key),
      update: async (key, value) => config().update(key, value, vscode.ConfigurationTarget.Global),
    },
    dialogs: {
      quickPick: async (items, options) =>
        vscode.window.showQuickPick([...items], {
          ignoreFocusOut: true,
          ...(options?.title === undefined ? {} : { title: options.title }),
          ...(options?.placeHolder === undefined ? {} : { placeHolder: options.placeHolder }),
        }),
      inputBox: async (options) =>
        vscode.window.showInputBox({
          ignoreFocusOut: true,
          ...(options?.title === undefined ? {} : { title: options.title }),
          ...(options?.prompt === undefined ? {} : { prompt: options.prompt }),
          ...(options?.placeHolder === undefined ? {} : { placeHolder: options.placeHolder }),
          ...(options?.value === undefined ? {} : { value: options.value }),
          ...(options?.password ? { password: true } : {}),
        }),
      confirm: async (message, options) => {
        const label = options?.confirmLabel ?? "OK";
        return (
          (await vscode.window.showWarningMessage(
            message,
            { modal: true, ...(options?.detail === undefined ? {} : { detail: options.detail }) },
            label,
          )) === label
        );
      },
      info: async (message, ...actions) =>
        vscode.window.showInformationMessage(message, ...actions),
      warning: async (message, ...actions) => vscode.window.showWarningMessage(message, ...actions),
      pickPath: async (options) => {
        const picked = await vscode.window.showOpenDialog({
          canSelectFiles: options?.canSelectFiles ?? true,
          canSelectFolders: options?.canSelectFolders ?? false,
          canSelectMany: false,
          ...(options?.title === undefined ? {} : { title: options.title }),
          ...(options?.defaultPath === undefined
            ? {}
            : { defaultUri: vscode.Uri.file(options.defaultPath) }),
        });
        return picked?.[0]?.fsPath;
      },
    },
    openExternal: async (url) => {
      try {
        return await vscode.env.openExternal(vscode.Uri.parse(url, true));
      } catch {
        return false;
      }
    },
    workspaceFolder: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
    postToView,
  };
}
