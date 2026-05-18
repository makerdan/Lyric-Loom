import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { ImportSongsDialog, type ImportSongsDialogHandle } from "./ImportSongsDialog";

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

vi.mock("@workspace/api-client-react", () => ({
  useImportSongs: () => ({
    mutate: vi.fn(),
    isPending: false,
    reset: vi.fn(),
  }),
}));

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function makeFile(name: string, content: string): File {
  return new File([content], name, { type: "text/plain" });
}

const MD_CONTENT = `# My Test Song\n\n## Lyrics\nHello world\nThis is a verse\n`;
const TXT_CONTENT = `My TXT Song\n─────────────\nLYRICS:\nSome lyrics here\n`;
const JSON_CONTENT = JSON.stringify({ songTitle: "My JSON Song", lyrics: "JSON lyrics" });

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("ImportSongsDialog — loadFiles (drag-and-drop entry point)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens the dialog and shows a preview when loadFiles is called with a .md file", async () => {
    const ref = createRef<ImportSongsDialogHandle>();
    render(<ImportSongsDialog ref={ref} onSuccess={vi.fn()} />);

    ref.current?.loadFiles([makeFile("my-song.md", MD_CONTENT)]);

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    expect(screen.getByText("My Test Song")).toBeInTheDocument();
    expect(screen.getByText(/1 song ready to import/i)).toBeInTheDocument();
  });

  it("opens the dialog and shows a preview when loadFiles is called with a .txt file", async () => {
    const ref = createRef<ImportSongsDialogHandle>();
    render(<ImportSongsDialog ref={ref} onSuccess={vi.fn()} />);

    ref.current?.loadFiles([makeFile("song.txt", TXT_CONTENT)]);

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    expect(screen.getByText("My TXT Song")).toBeInTheDocument();
  });

  it("opens the dialog and shows a preview when loadFiles is called with a .json file", async () => {
    const ref = createRef<ImportSongsDialogHandle>();
    render(<ImportSongsDialog ref={ref} onSuccess={vi.fn()} />);

    ref.current?.loadFiles([makeFile("song.json", JSON_CONTENT)]);

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    expect(screen.getByText("My JSON Song")).toBeInTheDocument();
  });

  it("shows an error for files exceeding 5 MB instead of crashing", async () => {
    const ref = createRef<ImportSongsDialogHandle>();
    render(<ImportSongsDialog ref={ref} onSuccess={vi.fn()} />);

    const bigContent = "x".repeat(6 * 1024 * 1024);
    ref.current?.loadFiles([makeFile("huge.md", bigContent)]);

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    expect(screen.getByText(/file too large/i)).toBeInTheDocument();
  });

  it("shows multiple song previews when multiple files are dropped", async () => {
    const ref = createRef<ImportSongsDialogHandle>();
    render(<ImportSongsDialog ref={ref} onSuccess={vi.fn()} />);

    ref.current?.loadFiles([
      makeFile("a.md", MD_CONTENT),
      makeFile("b.txt", TXT_CONTENT),
      makeFile("c.json", JSON_CONTENT),
    ]);

    await waitFor(() => {
      expect(screen.getByText(/3 songs ready to import/i)).toBeInTheDocument();
    });

    expect(screen.getByText("My Test Song")).toBeInTheDocument();
    expect(screen.getByText("My TXT Song")).toBeInTheDocument();
    expect(screen.getByText("My JSON Song")).toBeInTheDocument();
  });

  it("does not open the dialog when an empty FileList is provided", async () => {
    const ref = createRef<ImportSongsDialogHandle>();
    render(<ImportSongsDialog ref={ref} onSuccess={vi.fn()} />);

    ref.current?.loadFiles([]);

    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
