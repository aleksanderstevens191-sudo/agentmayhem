import {
  FolderKanbanIcon,
  FolderOpenIcon,
  GitBranchIcon,
  MessageSquareDashedIcon,
} from "lucide-react";

import { openCommandPalette } from "../commandPaletteBus";
import { openNewProjectDialog } from "./projectsHome/NewProjectDialog";
import { Button } from "./ui/button";

/**
 * The ways into new work: a folder, a cloned repository, a project with its own chat,
 * or no repository at all, which the agent can turn into one later.
 */
export function StartOptions(props: { readonly onNoRepository?: (() => void) | undefined }) {
  const options = [
    {
      label: "Folder",
      hint: "Pick a machine, then a folder on it",
      icon: FolderOpenIcon,
      run: () => openCommandPalette({ open: "add-project", start: "folder" }),
    },
    {
      label: "Repository",
      hint: "Pick a machine, then clone a repository to it",
      icon: GitBranchIcon,
      run: () => openCommandPalette({ open: "add-project", start: "repository" }),
    },
    ...(props.onNoRepository
      ? [
          {
            label: "No repository",
            hint: "A quick session in its own folder. Ask the agent to make a repo for it any time.",
            icon: MessageSquareDashedIcon,
            run: props.onNoRepository,
          },
        ]
      : []),
    {
      label: "Project",
      hint: "Name it, add files, and run several threads from a project chat",
      icon: FolderKanbanIcon,
      run: openNewProjectDialog,
    },
  ];
  return (
    <div role="group" aria-label="Start in" className="flex flex-wrap justify-center gap-2">
      {options.map(({ label, hint, icon: Icon, run }) => (
        <Button
          key={label}
          size="sm"
          variant="outline"
          title={hint}
          className="pointer-events-auto"
          onClick={run}
        >
          <Icon aria-hidden />
          {label}
        </Button>
      ))}
    </div>
  );
}
