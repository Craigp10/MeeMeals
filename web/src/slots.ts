import { useQuery } from "@tanstack/react-query";
import apis from "./api";

// Meal slots are user-defined data. Never hardcode slot names in the UI.
export const useSlots = () => {
  const query = useQuery({ queryKey: ["slots"], queryFn: async () => (await apis.getSlots()).data });
  const slots = [...(query.data ?? [])].sort((a, b) => a.position - b.position);
  return { ...query, slots };
};
