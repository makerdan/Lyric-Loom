import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Loader2, Home } from "lucide-react";
import type { Folder } from "@workspace/api-client-react";

function buildTree(folders: Folder[], parentId: number | null = null): Folder[] {
  return folders.filter((f) => f.parentId === parentId);
}

function FolderOption({
  folder,
  folders,
  depth,
  selected,
  onSelect,
}: {
  folder: Folder;
  folders: Folder[];
  depth: number;
  selected: number | null;
  onSelect: (id: number | null) => void;
}) {
  const children = buildTree(folders, folder.id);
  return (
    <>
      <button
        onClick={() => onSelect(folder.id)}
        className={`w-full text-left flex items-center gap-2 px-3 py-2 rounded text-sm transition-colors ${
          selected === folder.id ? "bg-primary/10 text-primary" : "hover:bg-accent"
        }`}
        style={{ paddingLeft: `${12 + depth * 16}px` }}
      >
        <span>{folder.icon}</span>
        <span className="truncate">{folder.name}</span>
      </button>
      {children.map((child) => (
        <FolderOption
          key={child.id}
          folder={child}
          folders={folders}
          depth={depth + 1}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </>
  );
}

export function MoveSongDialog({
  open,
  onOpenChange,
  folders,
  currentFolderId,
  onMove,
  isSaving,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: Folder[];
  currentFolderId: number | null;
  onMove: (folderId: number | null) => void;
  isSaving: boolean;
  title?: string;
}) {
  const [selected, setSelected] = useState<number | null>(currentFolderId);
  const realFolders = folders.filter((f) => !f.isSmart);
  const rootFolders = buildTree(realFolders, null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title ?? "Move to Folder"}</DialogTitle>
        </DialogHeader>
        <div className="max-h-64 overflow-y-auto space-y-0.5 py-2">
          <button
            onClick={() => setSelected(null)}
            className={`w-full text-left flex items-center gap-2 px-3 py-2 rounded text-sm transition-colors ${
              selected === null ? "bg-primary/10 text-primary" : "hover:bg-accent"
            }`}
          >
            <Home className="w-4 h-4" />
            <span>Unsorted (root)</span>
          </button>
          {rootFolders.map((folder) => (
            <FolderOption
              key={folder.id}
              folder={folder}
              folders={realFolders}
              depth={0}
              selected={selected}
              onSelect={setSelected}
            />
          ))}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => onMove(selected)}
            disabled={isSaving || selected === currentFolderId}
          >
            {isSaving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
            Move Here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
