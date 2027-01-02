// Keeps the guest's table session available to every customer screen.
//
//   const { session, isLoggedIn, isLoading, join, leave } = useSession();
//
// - The session TOKEN lives in localStorage, so a page refresh keeps the guest logged in.
// - The session DATA (orders, table number, bill status) is fetched from /sessions/me
//   with React Query, so any screen can refresh it with refetch().

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { getCustomerToken, setCustomerToken, saveGuest, saveQr } from "@/lib/storage";

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(getCustomerToken());

  const query = useQuery({
    queryKey: ["session"],
    queryFn: () => api.get("/sessions/me"),
    enabled: Boolean(token), // no token = nothing to load
    retry: false,
    staleTime: 10 * 1000,
  });

  // Forget the guest on this phone (used on logout and when the token stops working)
  const leave = useCallback(() => {
    setCustomerToken(null);
    setToken(null);
    queryClient.removeQueries({ queryKey: ["session"] });
  }, [queryClient]);

  // If the server says "token invalid / session not found", clear it so the guest can rejoin
  useEffect(() => {
    if (query.isError && query.error?.status === 401) leave();
  }, [query.isError, query.error, leave]);

  // Join a table: calls the API, then saves the token and the first copy of the session
  const join = useCallback(
    async ({ qrToken, name, phone }) => {
      const data = await api.post("/sessions/start", { qrToken, name, phone });

      setCustomerToken(data.token); // saved first, so the next API call already has it
      saveGuest({ name, phone });
      saveQr(qrToken);
      queryClient.setQueryData(["session"], data.session);
      setToken(data.token);

      return data.session;
    },
    [queryClient]
  );

  const value = useMemo(
    () => ({
      session: query.data || null,
      isLoggedIn: Boolean(token),
      isLoading: Boolean(token) && query.isLoading,
      join,
      leave,
      refetch: query.refetch,
    }),
    [query.data, query.isLoading, query.refetch, token, join, leave]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = () => {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside <SessionProvider>");
  return context;
};
