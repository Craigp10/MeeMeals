import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { errorMessage } from "./components/feedback/errors";
import { useToast } from "./components/feedback/Toast";

type Options<TVars, TData> = {
  mutationFn: (vars: TVars) => Promise<TData>;
  invalidate?: QueryKey[];
  success?: string | ((data: TData, vars: TVars) => string);
  onSuccess?: (data: TData, vars: TVars) => void;
  onError?: (err: unknown, vars: TVars) => void;
  // Skip the error toast when the caller shows the message itself, next to the form.
  quietErrors?: boolean;
};

// Every write goes through here so success and failure always reach the user as a
// toast, and the affected queries are refetched.
export function useApiMutation<TVars = void, TData = unknown>(opts: Options<TVars, TData>) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation<TData, unknown, TVars>({
    mutationFn: opts.mutationFn,
    onSuccess: async (data, vars) => {
      await Promise.all((opts.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (opts.success) toast.success(typeof opts.success === "function" ? opts.success(data, vars) : opts.success);
      opts.onSuccess?.(data, vars);
    },
    onError: (err, vars) => {
      if (!opts.quietErrors) toast.error(errorMessage(err));
      opts.onError?.(err, vars);
    },
  });
}
