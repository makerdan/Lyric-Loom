import { BookmarkCheck, X } from "lucide-react";

interface Bookmark {
  id: number;
  keyword: string;
}

interface BookmarkChipTrayProps {
  bookmarks: Bookmark[];
  onAppend: (keyword: string) => void;
  onRemove: (id: number) => void;
  className?: string;
}

export function BookmarkChipTray({
  bookmarks,
  onAppend,
  onRemove,
  className,
}: BookmarkChipTrayProps) {
  if (bookmarks.length === 0) return null;

  return (
    <div className={`space-y-1.5${className ? ` ${className}` : ""}`}>
      <p className="text-xs font-mono uppercase tracking-wider text-foreground/60 flex items-center gap-1.5">
        <BookmarkCheck className="w-3 h-3" />
        Bookmarks
      </p>
      <div className="flex flex-wrap gap-1.5">
        {bookmarks.map((bm) => (
          <span
            key={bm.id}
            className="inline-flex items-center gap-0.5 rounded-full text-xs border border-primary/25 bg-primary/10 text-primary"
          >
            <button
              type="button"
              onClick={() => onAppend(bm.keyword)}
              title={`Add "${bm.keyword}" to keyword styles`}
              className="px-2 py-0.5 hover:bg-primary/20 rounded-l-full transition-colors cursor-pointer"
            >
              {bm.keyword}
            </button>
            <button
              type="button"
              onClick={() => onRemove(bm.id)}
              title={`Remove "${bm.keyword}" bookmark`}
              aria-label={`Remove "${bm.keyword}" bookmark`}
              className="pr-1.5 pl-0.5 py-0.5 hover:bg-primary/20 rounded-r-full transition-colors cursor-pointer"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
