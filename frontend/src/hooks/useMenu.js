// Loads the menu once and shares it between the Menu and Cart screens.
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const useMenu = () => {
  const query = useQuery({
    queryKey: ["menu"],
    queryFn: () => api.get("/menu"), // [{ _id, name, items: [...] }]
    staleTime: 60 * 1000,
  });

  // id -> item, handy for checking "is this cart item still available?"
  const itemsById = new Map();
  (query.data || []).forEach((category) => category.items.forEach((item) => itemsById.set(item._id, item)));

  return { ...query, categories: query.data || [], itemsById };
};
