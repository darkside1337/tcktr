"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { WorkspaceMode } from "@/lib/routing/workspace-mode";

const WorkspaceModeContext = createContext<WorkspaceMode>("real");

export function WorkspaceModeProvider({
  mode,
  children,
}: {
  mode: WorkspaceMode;
  children: ReactNode;
}) {
  return (
    <WorkspaceModeContext.Provider value={mode}>
      {children}
    </WorkspaceModeContext.Provider>
  );
}

export function useWorkspaceMode(): WorkspaceMode {
  return useContext(WorkspaceModeContext);
}
