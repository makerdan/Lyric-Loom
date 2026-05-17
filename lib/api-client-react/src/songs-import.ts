import type { SavedSong } from "./generated/api.schemas";
import { customFetch } from "./custom-fetch";
import type { ErrorType } from "./custom-fetch";
import { useMutation } from "@tanstack/react-query";
import type { UseMutationOptions, UseMutationResult } from "@tanstack/react-query";

export interface ImportSongsFileEntry {
  filename: string;
  content: string;
}

export interface ImportSongsBody {
  files: ImportSongsFileEntry[];
}

export interface ImportSongError {
  filename: string;
  error: string;
}

export interface ImportSongsResponse {
  imported: SavedSong[];
  errors: ImportSongError[];
}

export const importSongs = async (
  body: ImportSongsBody,
  options?: RequestInit,
): Promise<ImportSongsResponse> =>
  customFetch<ImportSongsResponse>(`/api/songs/import`, {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  });

export const useImportSongs = <TError = ErrorType<unknown>, TContext = unknown>(options?: {
  mutation?: UseMutationOptions<ImportSongsResponse, TError, { data: ImportSongsBody }, TContext>;
}): UseMutationResult<ImportSongsResponse, TError, { data: ImportSongsBody }, TContext> => {
  const mutationKey = ["importSongs"];
  const { mutation: mutationOptions } = options ?? { mutation: { mutationKey } };
  const finalOptions =
    mutationOptions && "mutationKey" in mutationOptions && mutationOptions.mutationKey
      ? mutationOptions
      : { ...mutationOptions, mutationKey };

  return useMutation({
    ...finalOptions,
    mutationFn: ({ data }) => importSongs(data),
  });
};
