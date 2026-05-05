import React, { useRef, useState } from "react";
import {
  useGetKnowledgeDocs,
  useImportKnowledgeDoc,
  useDeleteKnowledgeDoc,
  useToggleKnowledgeDoc,
  getGetKnowledgeDocsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { format } from "date-fns";
import {
  Trash2,
  FileText,
  Loader2,
  AlertCircle,
  ShieldCheck,
  LogIn,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const BUILTIN_GROUP_KEY = "lyric-loom-kb-builtin-open";

export function KnowledgePage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user, isLoaded } = useUser();
  const isSignedIn = isLoaded && !!user;
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);

  const [builtinGroupOpen, setBuiltinGroupOpen] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(BUILTIN_GROUP_KEY);
      return stored === null ? true : stored === "true";
    } catch {
      return true;
    }
  });

  const toggleBuiltinGroup = () => {
    setBuiltinGroupOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(BUILTIN_GROUP_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const {
    data: docs,
    isLoading,
    isError,
  } = useGetKnowledgeDocs({
    query: { queryKey: getGetKnowledgeDocsQueryKey(), enabled: isSignedIn },
  });
  const importMutation = useImportKnowledgeDoc();
  const deleteMutation = useDeleteKnowledgeDoc();
  const toggleMutation = useToggleKnowledgeDoc();

  useKeyboardShortcuts([
    {
      key: "s",
      ctrlOrMeta: true,
      handler: () => {
        if (!isSignedIn || importMutation.isPending) return false;
        fileInputRef.current?.click();
        return true;
      },
    },
  ]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    importMutation.mutate(
      { data: { file, title: file.name.split(".")[0] } },
      {
        onSuccess: () => {
          toast({ title: "Document uploaded successfully" });
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeDocsQueryKey() });
          if (fileInputRef.current) fileInputRef.current.value = "";
        },
        onError: (err) => {
          toast({
            title: "Upload failed",
            description: err.message || "Failed to upload document",
            variant: "destructive",
          });
          if (fileInputRef.current) fileInputRef.current.value = "";
        },
      },
    );
  };

  const handleDelete = (id: number) => {
    setDeleteTarget(id);
  };

  const confirmDelete = () => {
    if (deleteTarget === null) return;
    deleteMutation.mutate(
      { id: deleteTarget },
      {
        onSuccess: () => {
          toast({ title: "Document deleted" });
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeDocsQueryKey() });
          setDeleteTarget(null);
        },
        onError: (err) => {
          toast({
            title: "Deletion failed",
            description: err.message,
            variant: "destructive",
          });
          setDeleteTarget(null);
        },
      },
    );
  };

  const handleToggle = (id: number) => {
    toggleMutation.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetKnowledgeDocsQueryKey() });
        },
        onError: (err) => {
          toast({
            title: "Toggle failed",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  return (
    <>
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              This document will be permanently removed from your Knowledge Base and can't be
              recovered.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="flex flex-col h-full overflow-y-auto p-8 pb-[50vh] bg-background">
        <div className="max-w-5xl mx-auto w-full space-y-8">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Knowledge Base</h1>
            <p className="text-foreground text-lg">
              Manage the reference documents that teach the AI how to generate better Suno outputs.
            </p>
          </div>

          <Card className="border-border bg-card/50">
            <CardHeader>
              <CardTitle>Upload Reference Material</CardTitle>
              <CardDescription>
                Upload plain text or Markdown files (.txt, .md) containing Suno prompting guides,
                style references, or tips.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-4">
                <div className="grid w-full max-w-sm items-center gap-1.5">
                  <Label htmlFor="knowledge-doc">Document File</Label>
                  <Input
                    id="knowledge-doc"
                    type="file"
                    accept=".txt,.md,.text"
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                    disabled={!isSignedIn || importMutation.isPending}
                    className="bg-background cursor-pointer"
                    data-testid="input-upload-doc"
                  />
                </div>
                {importMutation.isPending && (
                  <div className="flex items-center gap-2 text-sm text-foreground mb-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Uploading...
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Documents</h2>

            {!isLoaded || (isSignedIn && isLoading) ? (
              <div className="flex flex-col items-center justify-center py-12 text-foreground">
                <Loader2 className="w-8 h-8 animate-spin mb-4 text-primary" />
                Loading documents...
              </div>
            ) : !isSignedIn ? (
              <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed border-border rounded-lg bg-card/30 gap-4">
                <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                  <LogIn className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="text-lg font-medium">Sign in to access your Knowledge Base</h3>
                  <p className="text-foreground mt-1 text-sm">
                    Your documents are private to your account. Please sign in to view or upload
                    them.
                  </p>
                </div>
                <Button asChild variant="default" size="sm">
                  <a href="/sign-in">Sign in</a>
                </Button>
              </div>
            ) : isError ? (
              <div className="flex flex-col items-center justify-center py-12 text-destructive bg-destructive/10 rounded-lg border border-destructive/20">
                <AlertCircle className="w-8 h-8 mb-4" />
                Failed to load knowledge documents.
              </div>
            ) : !docs || docs.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-border rounded-lg bg-card/30">
                <FileText className="w-12 h-12 mx-auto text-foreground/50 mb-4" />
                <h3 className="text-lg font-medium">No documents found</h3>
                <p className="text-foreground mt-1">
                  Upload a document to give the AI more context.
                </p>
              </div>
            ) : (
              (() => {
                const systemDocs = docs.filter((d) => d.isSystem);
                const userDocs = docs.filter((d) => !d.isSystem);

                const renderDocRow = (doc: (typeof docs)[number]) => (
                  <TableRow
                    key={doc.id}
                    className="hover:bg-muted/30 transition-colors"
                    data-testid={`row-doc-${doc.id}`}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        {doc.isSystem ? (
                          <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-primary shrink-0" />
                        )}
                        <span
                          className={
                            doc.isActive ? "" : "text-muted-foreground line-through opacity-60"
                          }
                        >
                          {doc.title || "Untitled Document"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs font-mono text-foreground/70">
                      {doc.isSystem ? (
                        <Badge
                          variant="secondary"
                          className="text-xs shrink-0"
                          data-testid={`badge-system-${doc.id}`}
                        >
                          Built-in
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs shrink-0">
                          Uploaded
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-foreground/70">
                      {doc.filename}
                    </TableCell>
                    <TableCell className="text-sm text-foreground/70">
                      {doc.createdAt ? format(new Date(doc.createdAt), "MMM d, yyyy") : "Unknown"}
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={doc.isActive}
                        onCheckedChange={() => handleToggle(doc.id)}
                        disabled={toggleMutation.isPending}
                        aria-label={`Toggle ${doc.title}`}
                        data-testid={`toggle-doc-${doc.id}`}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      {!doc.isSystem && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(doc.id)}
                          disabled={deleteMutation.isPending}
                          className="text-foreground/60 hover:text-destructive hover:bg-destructive/10"
                          data-testid={`btn-delete-doc-${doc.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );

                return (
                  <div className="rounded-md border border-border bg-card overflow-hidden shadow-sm">
                    <Table>
                      <TableHeader className="bg-muted/50">
                        <TableRow>
                          <TableHead className="w-[300px]">Title</TableHead>
                          <TableHead className="w-[100px]">Type</TableHead>
                          <TableHead>Filename</TableHead>
                          <TableHead>Uploaded</TableHead>
                          <TableHead className="text-center">Active</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {systemDocs.length > 0 && (
                          <>
                            <TableRow
                              className="bg-muted/30 hover:bg-muted/40 cursor-pointer select-none"
                              onClick={toggleBuiltinGroup}
                              data-testid="group-header-builtin"
                            >
                              <TableCell colSpan={6} className="py-2">
                                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-foreground/70">
                                  {builtinGroupOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                                  <span>Built-in</span>
                                  <span className="text-foreground/40 normal-case font-normal tracking-normal">
                                    ({systemDocs.length})
                                  </span>
                                </div>
                              </TableCell>
                            </TableRow>
                            {builtinGroupOpen && systemDocs.map(renderDocRow)}
                          </>
                        )}
                        {userDocs.map(renderDocRow)}
                      </TableBody>
                    </Table>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default KnowledgePage;
