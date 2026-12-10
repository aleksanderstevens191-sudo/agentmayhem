import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { useRightPanelStore } from "../../rightPanelStore";

/** A project chat opens beside its project's threads until the user arranges the panel. */
export function useProjectChatPanel(threadRef: ScopedThreadRef | null, isProjectChat: boolean) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers the project panel once per visited project chat
  useEffect(() => {
    if (threadRef === null || !isProjectChat) return;
    const panels = useRightPanelStore.getState();
    const revision = panels.getUserActionRevision(threadRef);
    if (revision !== 0) return;
    panels.openProactive(threadRef, { id: "project", kind: "project" }, revision);
  }, [threadRef, isProjectChat]);
}
