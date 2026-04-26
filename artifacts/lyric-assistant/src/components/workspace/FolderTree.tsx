import { useState, useRef, useCallback, useEffect } from "react";
import { ChevronRight, ChevronDown, MoreHorizontal, Filter } from "lucide-react";
import type { Folder, SavedSong } from "@workspace/api-client-react";
import { ContextMenu, type ContextMenuEntry, type ContextMenuPosition } from "./ContextMenu";

const EXPAND_KEY = "lyric-loom-folder-expand";

function loadExpanded(): Record<number, boolean> {
  try {
    const raw = sessionStorage.getItem(EXPAND_KEY);
    return raw ? (JSON.parse(raw) as Record<number, boolean>) : {};
  } catch {
    return {};
  }
}

function saveExpanded(state: Record<number, boolean>) {
  try {
    sessionStorage.setItem(EXPAND_KEY, JSON.stringify(state));
  } catch {}
}

export interface FolderTreeProps {
  folders: Folder[];
  songs: SavedSong[];
  renderSong: (song: SavedSong, folderId: number | null) => React.ReactNode;
  onFolderEdit: (folder: Folder) => void;
  onFolderDelete: (folder: Folder) => void;
  onFolderMove: (folder: Folder) => void;
  onFolderExport: (folder: Folder) => void;
  collapseAll: number;
  expandAll: number;
  announceRef: React.RefObject<((msg: string) => void) | null>;
  cutItemId?: { type: "song" | "folder"; id: number } | null;
  onPaste?: (targetFolderId: number | null) => void;
}

interface DragState {
  type: "song" | "folder";
  id: number;
  folderId: number | null;
}

export function FolderTree({
  folders,
  songs,
  renderSong,
  onFolderEdit,
  onFolderDelete,
  onFolderMove,
  onFolderExport,
  collapseAll,
  expandAll,
  announceRef,
  cutItemId,
  onPaste,
}: FolderTreeProps) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>(loadExpanded);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    position: ContextMenuPosition;
    items: ContextMenuEntry[];
  } | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  useEffect(() => {
    if (collapseAll > 0) {
      const next: Record<number, boolean> = {};
      folders.forEach((f) => (next[f.id] = false));
      setExpanded(next);
      saveExpanded(next);
    }
  }, [collapseAll, folders]);

  useEffect(() => {
    if (expandAll > 0) {
      const next: Record<number, boolean> = {};
      folders.forEach((f) => (next[f.id] = true));
      setExpanded(next);
      saveExpanded(next);
    }
  }, [expandAll, folders]);

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      saveExpanded(next);
      return next;
    });
  };

  const handleFolderContext = (e: React.MouseEvent, folder: Folder) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      position: { x: e.clientX, y: e.clientY },
      items: buildFolderMenuItems(folder),
    });
  };

  const buildFolderMenuItems = (folder: Folder): ContextMenuEntry[] => [
    {
      label: "Rename / Edit",
      onClick: () => onFolderEdit(folder),
    },
    {
      label: "Move to Folder",
      onClick: () => onFolderMove(folder),
    },
    {
      label: "Export as ZIP",
      onClick: () => onFolderExport(folder),
    },
    { separator: true },
    {
      label: "Delete Folder",
      danger: true,
      onClick: () => onFolderDelete(folder),
    },
  ];

  const renderFolder = (folder: Folder, depth = 0): React.ReactNode => {
    const isOpen = expanded[folder.id] ?? false;
    const children = folders.filter((f) => f.parentId === folder.id);
    const folderSongs = songs.filter((s) => s.folderId === folder.id && !s.isDeleted);
    const hasChildren = children.length > 0 || folderSongs.length > 0;
    const isDragTarget = dragOver === folder.id;
    const isCut = cutItemId?.type === "folder" && cutItemId.id === folder.id;

    return (
      <div
        key={folder.id}
        role="treeitem"
        aria-expanded={hasChildren ? isOpen : undefined}
        aria-selected={false}
        tabIndex={-1}
        onKeyDown={(e) => handleFolderKeyDown(e, folder, hasChildren, isOpen)}
        className={`outline-none ${isCut ? "opacity-50" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(folder.id);
        }}
        onDragLeave={() => setDragOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(null);
          if (!dragState) return;
          onPaste?.(folder.id);
        }}
        onContextMenu={(e) => handleFolderContext(e, folder)}
      >
        <div
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer select-none transition-colors group ${
            isDragTarget ? "bg-primary/15 ring-1 ring-primary/30" : "hover:bg-accent/60"
          }`}
          style={{ paddingLeft: `${8 + depth * 16}px` }}
          onClick={() => toggle(folder.id)}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            setDragState({ type: "folder", id: folder.id, folderId: folder.parentId });
          }}
          onDragEnd={() => setDragState(null)}
        >
          <span className="w-4 h-4 flex items-center justify-center shrink-0 text-foreground/60">
            {hasChildren ? (
              isOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )
            ) : null}
          </span>
          <span className="text-base leading-none">{folder.isSmart ? "🔍" : folder.icon}</span>
          {folder.isSmart ? (
            <Filter className="w-3 h-3 text-primary/60 -ml-0.5 shrink-0" />
          ) : (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: folder.color }}
            />
          )}
          <span className="text-sm font-medium truncate flex-1">{folder.name}</span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setContextMenu({
                position: { x: e.clientX, y: e.clientY },
                items: buildFolderMenuItems(folder),
              });
            }}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded hover:bg-accent transition-opacity"
            aria-label={`Actions for ${folder.name}`}
            tabIndex={0}
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>

        {isOpen && (
          <div role="group">
            {children.map((child) => renderFolder(child, depth + 1))}
            {folderSongs.map((song) => (
              <div
                key={song.id}
                style={{ paddingLeft: `${8 + (depth + 1) * 16}px` }}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setDragState({ type: "song", id: song.id, folderId: folder.id });
                }}
                onDragEnd={() => setDragState(null)}
              >
                {renderSong(song, folder.id)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const handleFolderKeyDown = (
    e: React.KeyboardEvent,
    folder: Folder,
    hasChildren: boolean,
    isOpen: boolean,
  ) => {
    const el = e.currentTarget as HTMLElement;
    if (e.key === "ArrowRight") {
      if (hasChildren && !isOpen) toggle(folder.id);
      e.preventDefault();
    } else if (e.key === "ArrowLeft") {
      if (isOpen) toggle(folder.id);
      e.preventDefault();
    } else if (e.key === "Enter" || e.key === " ") {
      toggle(folder.id);
      announceRef.current?.(isOpen ? `${folder.name} collapsed` : `${folder.name} expanded`);
      e.preventDefault();
    } else if (e.key === "Delete") {
      onFolderDelete(folder);
      e.preventDefault();
    } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      const rect = el.getBoundingClientRect();
      setContextMenu({
        position: { x: rect.left, y: rect.bottom },
        items: buildFolderMenuItems(folder),
      });
      e.preventDefault();
    } else if (e.key === "ArrowDown") {
      const next = el.nextElementSibling as HTMLElement | null;
      next?.focus();
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      const prev = el.previousElementSibling as HTMLElement | null;
      prev?.focus();
      e.preventDefault();
    }
  };

  const rootFolders = folders.filter((f) => f.parentId === null);
  const rootSongs = songs.filter((s) => s.folderId === null && !s.isDeleted);

  return (
    <div
      role="tree"
      aria-label="Song folders"
      className="space-y-0.5"
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
        }
      }}
    >
      {rootFolders.map((folder) => renderFolder(folder))}
      {rootSongs.map((song) => (
        <div
          key={song.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            setDragState({ type: "song", id: song.id, folderId: null });
          }}
          onDragEnd={() => setDragState(null)}
        >
          {renderSong(song, null)}
        </div>
      ))}

      {contextMenu && (
        <ContextMenu
          position={contextMenu.position}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
}
