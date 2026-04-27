import { ImageIcon } from "lucide-react";

export function CoverArtPage() {
  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 bg-background">
      <div className="max-w-3xl mx-auto w-full space-y-4">
        <div className="flex items-center gap-3">
          <ImageIcon className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Cover Art</h1>
        </div>
        <p className="text-muted-foreground text-sm">Coming soon.</p>
      </div>
    </div>
  );
}

export default CoverArtPage;
