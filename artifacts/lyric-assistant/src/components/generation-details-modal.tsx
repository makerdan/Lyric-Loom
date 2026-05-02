import { useEffect, useState } from "react";
import { Copy, Loader2, Sparkles, Wand2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  getGenerationRecord,
  getSnapshotGenerationRecord,
  type GenerationRecord,
} from "@workspace/api-client-react";

export type GenerationDetailsSource =
  | { kind: "record"; id: number }
  | { kind: "snapshot"; id: number };

export async function fetchGenerationRecord(
  source: GenerationDetailsSource,
): Promise<GenerationRecord | null> {
  const data =
    source.kind === "record"
      ? await getGenerationRecord(source.id)
      : await getSnapshotGenerationRecord(source.id);
  return (data as GenerationRecord | null) ?? null;
}

export function GenerationDetailsModal({
  open,
  onClose,
  source,
  title,
  onUsePrompt,
}: {
  open: boolean;
  onClose: () => void;
  source: GenerationDetailsSource | null;
  title: string;
  onUsePrompt?: (prompt: string) => void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [record, setRecord] = useState<GenerationRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !source) {
      setRecord(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchGenerationRecord(source)
      .then((data) => {
        if (!cancelled) setRecord(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load generation details");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, source]);

  const handleCopy = () => {
    if (!record) return;
    navigator.clipboard
      .writeText(record.prompt)
      .then(() => toast({ title: "Prompt copied" }))
      .catch(() => toast({ title: "Failed to copy prompt", variant: "destructive" }));
  };

  const handleUse = () => {
    if (!record || !onUsePrompt) return;
    onUsePrompt(record.prompt);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="w-4 h-4 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription className="text-xs">
            The exact prompt, model, settings, and retrieved terms used by the AI for this output.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="text-sm text-destructive py-4">{error}</div>
        ) : !record ? (
          <div className="py-6 text-sm text-muted-foreground">
            No generation record was captured for this item.
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <Section label="Prompt">
              <p className="whitespace-pre-wrap font-mono text-xs bg-muted/40 rounded p-3">
                {record.prompt}
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={handleCopy}
                >
                  <Copy className="w-3 h-3" />
                  Copy prompt
                </Button>
                {onUsePrompt && (
                  <Button size="sm" className="h-7 text-xs gap-1" onClick={handleUse}>
                    <Wand2 className="w-3 h-3" />
                    Use as starting point
                  </Button>
                )}
              </div>
            </Section>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Model" value={record.model} />
              <Field label="Created" value={new Date(record.createdAt).toLocaleString()} />
            </div>
            <Section label="Settings snapshot">
              <pre className="text-xs font-mono bg-muted/40 rounded p-3 overflow-x-auto">
                {JSON.stringify(record.settings, null, 2)}
              </pre>
            </Section>
            <Section label={`Retrieved terms (${record.retrievedTerms.length})`}>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {record.retrievedTerms.map((t) => (
                  <span
                    key={t.id}
                    className="text-[10px] bg-muted/60 border border-border rounded px-1.5 py-0.5"
                    title={t.elementType ?? undefined}
                  >
                    {t.keyword}
                  </span>
                ))}
                {record.retrievedTerms.length === 0 && (
                  <span className="text-xs text-muted-foreground">None</span>
                )}
              </div>
            </Section>
            <Section label="Response">
              <pre className="text-xs font-mono bg-muted/40 rounded p-3 overflow-x-auto max-h-64 overflow-y-auto">
                {JSON.stringify(record.response, null, 2)}
              </pre>
            </Section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      {children}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="text-xs font-mono mt-0.5 break-all">{value}</div>
    </div>
  );
}
