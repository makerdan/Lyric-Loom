import { useState, useEffect, useRef } from "react";
import { ChevronRight, ChevronDown, MoreHorizontal, Filter } from "lucide-react";
import type { Folder, SavedSongSummary } from "@workspace/api-client-react";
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

const folderKey = (id: number) => `folder-${id}`;
const songKey = (id: number) => `song-${id}`;

export interface FolderTreeProps {
  folders: Folder[];
  songs: SavedSongSummary[];
  renderSong: (song: SavedSongSummary, folderId: number | null) => React.ReactNode;
  onFolderEdit: (folder: Folder) => void;
  onFolderDelete: (folder: Folder) => void;
  onFolderMove: (folder: Folder) => void;
  onFolderExport: (folder: Folder) => void;
  collapseAll: number;
  expandAll: number;
  announceRef: React.RefObject<((msg: string) => void) | null>;
  cutItemId?: { type: "song" | "folder"; id: number } | null;
  onCut?: (item: { type: "song" | "folder"; id: number }) => void;
  onPaste?: (
    targetFolderId: number | null,
    source?: { type: "song" | "folder"; id: number },
  ) => void;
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
  onCut,
  onPaste,
}: FolderTreeProps) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>(loadExpanded);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [rootDropOver, setRootDropOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    position: ContextMenuPosition;
    items: ContextMenuEntry[];
  } | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const [rovingItemKey, setRovingItemKey] = useState<string | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);

  const rootFolders = folders.filter((f) => f.parentId === null);
  const rootSongs = songs.filter((s) => s.folderId === null && !s.isDeleted);

  const effectiveRovingKey =
    rovingItemKey ??
    (rootFolders[0]
      ? folderKey(rootFolders[0].id)
      : rootSongs[0]
        ? songKey(rootSongs[0].id)
        : null);

  const getAllVisibleTreeItems = (): HTMLElement[] => {
    if (!treeRef.current) return [];
    return Array.from(treeRef.current.querySelectorAll<HTMLElement>('[role="treeitem"]'));
  };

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

  const handleSongKeyDown = (e: React.KeyboardEvent, _song: SavedSongSummary) => {
    const el = e.currentTarget as HTMLElement;

    // Song treeitems are rendered inside their parent folder treeitem, so
    // every navigation key here would otherwise bubble up to the folder's
    // own onKeyDown and move focus a second time (e.g. ArrowDown would land
    // on the song, then the folder handler would yank it back to the next
    // sibling of the folder). Stop propagation for the keys we handle so
    // the song handler "wins".
    const NAV_KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "Enter", " ", "Home", "End"]);
    if (NAV_KEYS.has(e.key)) {
      e.stopPropagation();
    }

    if ((e.ctrlKey || e.metaKey) && e.key === "x") {
      e.preventDefault();
      e.stopPropagation();
      onCut?.({ type: "song", id: _song.id });
      announceRef.current?.(`${_song.songTitle.split("\n")[0] || "Song"} ready to paste`);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === "v") {
      e.preventDefault();
      e.stopPropagation();
      if (cutItemId) {
        const targetFolderId = _song.folderId ?? null;
        onPaste?.(targetFolderId, cutItemId);
        const location =
          targetFolderId == null
            ? "Unfiled"
            : (folders.find((f) => f.id === targetFolderId)?.name ?? "folder");
        announceRef.current?.(`Moved into ${location}`);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const all = getAllVisibleTreeItems();
      const idx = all.indexOf(el);
      if (idx >= 0 && idx < all.length - 1) all[idx + 1].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const all = getAllVisibleTreeItems();
      const idx = all.indexOf(el);
      if (idx > 0) all[idx - 1].focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const parent = el.parentElement?.closest<HTMLElement>('[role="treeitem"]');
      parent?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const toggle = el.querySelector<HTMLElement>(
        '[aria-label="Expand song"], [aria-label="Collapse song"]',
      );
      if (toggle) {
        toggle.click();
      } else {
        const first = el.querySelector<HTMLElement>("button, a, [role='button']");
        first?.click();
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      getAllVisibleTreeItems()[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const all = getAllVisibleTreeItems();
      all[all.length - 1]?.focus();
    }
  };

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
        tabIndex={folderKey(folder.id) === effectiveRovingKey ? 0 : -1}
        onFocus={(e) => {
          if (e.target === e.currentTarget) setRovingItemKey(folderKey(folder.id));
        }}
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
          onPaste?.(folder.id, dragState);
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
            {folderSongs.map((song) => {
              const isSongCut = cutItemId?.type === "song" && cutItemId.id === song.id;
              return (
                <div
                  key={song.id}
                  role="treeitem"
                  aria-selected={false}
                  tabIndex={songKey(song.id) === effectiveRovingKey ? 0 : -1}
                  style={{ paddingLeft: `${8 + (depth + 1) * 16}px` }}
                  className={`outline-none ${isSongCut ? "opacity-50" : ""}`}
                  onFocus={(e) => {
                    if (e.target === e.currentTarget) setRovingItemKey(songKey(song.id));
                  }}
                  onKeyDown={(e) => handleSongKeyDown(e, song)}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    setDragState({ type: "song", id: song.id, folderId: folder.id });
                  }}
                  onDragEnd={() => setDragState(null)}
                >
                  {renderSong(song, folder.id)}
                </div>
              );
            })}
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

    // Folder treeitems can be nested inside other folder treeitems.  Without
    // stopPropagation, a key fired on a child folder bubbles up and triggers
    // the parent folder's handler a second time — e.g. ArrowLeft on a
    // collapsed child would also collapse the open parent.  Stop propagation
    // for every key this handler owns so the child handler always "wins".
    const OWNED_KEYS = new Set([
      "ArrowDown",
      "ArrowUp",
      "ArrowLeft",
      "ArrowRight",
      "Enter",
      " ",
      "Delete",
      "Home",
      "End",
      "ContextMenu",
    ]);
    const isCutKey = (e.ctrlKey || e.metaKey) && e.key === "x";
    const isPasteKey = (e.ctrlKey || e.metaKey) && e.key === "v";
    if (OWNED_KEYS.has(e.key) || (e.shiftKey && e.key === "F10") || isCutKey || isPasteKey) {
      e.stopPropagation();
    }

    if (isCutKey) {
      e.preventDefault();
      onCut?.({ type: "folder", id: folder.id });
      announceRef.current?.(`${folder.name} ready to paste`);
      return;
    }

    if (isPasteKey) {
      e.preventDefault();
      if (cutItemId) {
        onPaste?.(folder.id, cutItemId);
        announceRef.current?.(`Moved into ${folder.name}`);
      }
      return;
    }

    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (hasChildren && !isOpen) {
        toggle(folder.id);
        announceRef.current?.(`${folder.name} expanded`);
      } else if (hasChildren && isOpen) {
        const firstChild = el.querySelector<HTMLElement>('[role="treeitem"]');
        firstChild?.focus();
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (isOpen) {
        toggle(folder.id);
        announceRef.current?.(`${folder.name} collapsed`);
      } else {
        const parent = el.parentElement?.closest<HTMLElement>('[role="treeitem"]');
        parent?.focus();
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle(folder.id);
      announceRef.current?.(isOpen ? `${folder.name} collapsed` : `${folder.name} expanded`);
    } else if (e.key === "Delete") {
      e.preventDefault();
      onFolderDelete(folder);
    } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      setContextMenu({
        position: { x: rect.left, y: rect.bottom },
        items: buildFolderMenuItems(folder),
      });
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const all = getAllVisibleTreeItems();
      const idx = all.indexOf(el);
      if (idx >= 0 && idx < all.length - 1) all[idx + 1].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const all = getAllVisibleTreeItems();
      const idx = all.indexOf(el);
      if (idx > 0) all[idx - 1].focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      getAllVisibleTreeItems()[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const all = getAllVisibleTreeItems();
      all[all.length - 1]?.focus();
    }
  };

  const handleTreeRootKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "v") {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      if (cutItemId) {
        onPaste?.(null, cutItemId);
        announceRef.current?.("Moved into Unfiled");
      }
    }
  };

  return (
    <div
      ref={treeRef}
      role="tree"
      aria-label="Song folders"
      className="space-y-0.5"
      onKeyDown={handleTreeRootKeyDown}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
        }
      }}
    >
      {rootFolders.map((folder) => renderFolder(folder))}
      {rootSongs.map((song) => {
        const isSongCut = cutItemId?.type === "song" && cutItemId.id === song.id;
        return (
          <div
            key={song.id}
            role="treeitem"
            aria-selected={false}
            tabIndex={songKey(song.id) === effectiveRovingKey ? 0 : -1}
            className={`outline-none ${isSongCut ? "opacity-50" : ""}`}
            onFocus={(e) => {
              if (e.target === e.currentTarget) setRovingItemKey(songKey(song.id));
            }}
            onKeyDown={(e) => handleSongKeyDown(e, song)}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              setDragState({ type: "song", id: song.id, folderId: null });
            }}
            onDragEnd={() => setDragState(null)}
          >
            {renderSong(song, null)}
          </div>
        );
      })}

      {dragState && dragState.folderId !== null && (
        <div
          aria-hidden="true"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setRootDropOver(true);
          }}
          onDragLeave={() => setRootDropOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setRootDropOver(false);
            if (!dragState) return;
            onPaste?.(null, dragState);
          }}
          className={`mt-1 mx-1 rounded-md border-2 border-dashed transition-all duration-150 flex items-center justify-center text-xs select-none ${
            rootDropOver
              ? "border-primary/60 bg-primary/10 text-primary h-10"
              : "border-muted-foreground/20 text-muted-foreground/50 h-7"
          }`}
        >
          {rootDropOver ? "Drop to remove from folder" : "Unfiled"}
        </div>
      )}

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
