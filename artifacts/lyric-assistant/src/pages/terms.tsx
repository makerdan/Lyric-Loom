import React, { useState, useRef } from "react";
import { useGetTerms, useImportTerms, getGetTermsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Search, BookOpen, Loader2, AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useDebounce } from "@/hooks/use-debounce";

export function TermsPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const {
    data: termsData,
    isLoading,
    isError,
  } = useGetTerms(
    { q: debouncedSearch, limit: 50 },
    { query: { enabled: true, queryKey: getGetTermsQueryKey({ q: debouncedSearch, limit: 50 }) } },
  );

  const importMutation = useImportTerms();

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    importMutation.mutate(
      { data: { file } },
      {
        onSuccess: (res) => {
          toast({
            title: "Terms imported successfully",
            description: `Imported ${res.imported} terms (${res.skipped} skipped).`,
          });
          queryClient.invalidateQueries({ queryKey: getGetTermsQueryKey() });
          if (fileInputRef.current) fileInputRef.current.value = "";
        },
        onError: (err) => {
          toast({
            title: "Import failed",
            description: err.message || "Failed to import terms",
            variant: "destructive",
          });
          if (fileInputRef.current) fileInputRef.current.value = "";
        },
      },
    );
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 bg-background">
      <div className="max-w-6xl mx-auto w-full space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Music Terms</h1>
            <p className="text-muted-foreground text-lg max-w-2xl">
              Browse the library of musical keywords and styles the AI uses to construct precise
              Suno prompts.
            </p>
          </div>

          <Card className="border-border bg-card/50 min-w-[300px]">
            <CardHeader className="py-4">
              <CardTitle className="text-sm">Import Database</CardTitle>
            </CardHeader>
            <CardContent className="pb-4">
              <div className="flex items-center gap-2">
                <Input
                  id="terms-upload"
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  disabled={importMutation.isPending}
                  className="bg-background text-xs h-8 cursor-pointer"
                  data-testid="input-upload-terms"
                />
                {importMutation.isPending && (
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search keywords, genres, or descriptions..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 h-12 text-lg bg-card border-border shadow-sm focus-visible:ring-primary rounded-xl"
            data-testid="input-search-terms"
          />
        </div>

        <div className="space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin mb-4 text-primary" />
              Searching terms...
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-20 text-destructive bg-destructive/10 rounded-lg border border-destructive/20">
              <AlertCircle className="w-8 h-8 mb-4" />
              Failed to load terms database.
            </div>
          ) : !termsData?.terms || termsData.terms.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-border rounded-xl bg-card/30">
              <BookOpen className="w-12 h-12 mx-auto text-muted-foreground opacity-50 mb-4" />
              <h3 className="text-lg font-medium">No terms found</h3>
              <p className="text-muted-foreground mt-1">
                Try a different search query or import a database file.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {termsData.terms.map((term) => (
                <Card
                  key={term.id}
                  className="border-border bg-card hover:border-primary/50 transition-colors shadow-sm group"
                  data-testid={`card-term-${term.id}`}
                >
                  <CardHeader className="pb-2">
                    <div className="flex justify-between items-start">
                      <CardTitle className="text-lg font-bold text-primary group-hover:text-primary-foreground transition-colors">
                        {term.keyword}
                      </CardTitle>
                      {term.category && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px] uppercase tracking-wider bg-background/50 border-border"
                        >
                          {term.category}
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">
                      {term.definition || "No definition provided."}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {termsData && termsData.terms.length > 0 && (
            <div className="text-center text-sm text-muted-foreground pt-8 pb-4">
              Showing top results. Use search to find specific terms.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
