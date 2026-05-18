import { customFetch } from "./custom-fetch";
import type { ErrorType } from "./custom-fetch";
import { useMutation } from "@tanstack/react-query";
import type { UseMutationOptions, UseMutationResult } from "@tanstack/react-query";

export interface ExportZipBody {
  ids: number[];
  format: "txt" | "md";
}

export const exportSongsZip = async (body: ExportZipBody, options?: RequestInit): Promise<Blob> =>
  customFetch<Blob>(`/api/songs/export-zip`, {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
    responseType: "blob",
  });

export const useExportSongsZip = <TError = ErrorType<unknown>, TContext = unknown>(options?: {
  mutation?: UseMutationOptions<Blob, TError, { data: ExportZipBody }, TContext>;
}): UseMutationResult<Blob, TError, { data: ExportZipBody }, TContext> => {
  const mutationKey = ["exportSongsZip"];
  const { mutation: mutationOptions } = options ?? { mutation: { mutationKey } };
  const finalOptions =
    mutationOptions && "mutationKey" in mutationOptions && mutationOptions.mutationKey
      ? mutationOptions
      : { ...mutationOptions, mutationKey };

  return useMutation({
    ...finalOptions,
    mutationFn: ({ data }) => exportSongsZip(data),
  });
};
