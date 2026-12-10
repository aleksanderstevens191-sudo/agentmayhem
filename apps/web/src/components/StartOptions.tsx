import { FolderKanbanIcon, FolderOpenIcon, GitBranchIcon } from "lucide-react";

import { openCommandPalette } from "../commandPaletteBus";
import { openNewProjectDialog } from "./projectsHome/NewProjectDialog";
import { Button } from "./ui/button";

/** The three ways into new work: a folder, a cloned repository, or a project with its own chat. */
export function StartOptions() {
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
