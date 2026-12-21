import { useState, useEffect, createContext } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import NotFound from "./pages/NotFound/NotFound";
import Dashboard from "./pages/Dashboard/Dashboard";
import Home from "./pages/Homepage/Homepage";
import Meals from "./pages/Meals/Meals";
import Calendar from "./pages/Calendar/Calendar";
import Slots from "./pages/Slots/Slots";
import ShoppingLists from "./pages/Shopping/ShoppingLists";
import ShoppingListPage from "./pages/Shopping/ShoppingListPage";
import "./App.scss";
import * as apis from "./api";
import { ToastProvider } from "./components/feedback/Toast";

function getWindowDimensions(): windowSize {
  const { innerWidth: width, innerHeight: height } = window;
  return { width, height };
}

function useWindowDimensions(): windowSize {
  const [windowDimensions, setWindowDimensions] = useState<windowSize>(getWindowDimensions());

  useEffect(() => {
    function handleResize(): void {
      setWindowDimensions(getWindowDimensions());
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return windowDimensions;
}

type User = {
  id: string;
  username: string;
  email: string;
};

type windowSize = {
  width: number;
  height: number;
};

export const userContext = createContext<User>({ id: "", username: "", email: "" });
export const windowSizeContext = createContext<windowSize>({ width: 0, height: 0 });

const queryClient = new QueryClient();

const Shell = () => {
  const { height, width } = useWindowDimensions();
  // Auth is a no-op for now (see #51); the user is a fixed dev user.
  const { data } = useQuery({ queryKey: ["me"], queryFn: async () => (await apis.getCurrentUser()).data });

  return (
    <div className="app">
      {data ? (
        <userContext.Provider value={data}>
          <windowSizeContext.Provider value={{ width, height }}>
            <Routes>
              <Route element={<Dashboard />}>
                <Route index element={<Home />} />
                <Route path="meals" element={<Meals />} />
                <Route path="calendar" element={<Calendar />} />
                <Route path="slots" element={<Slots />} />
                <Route path="shopping" element={<ShoppingLists />} />
                <Route path="shopping/:id" element={<ShoppingListPage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </windowSizeContext.Provider>
        </userContext.Provider>
      ) : null}
    </div>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ToastProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </ToastProvider>
  </QueryClientProvider>
);

export default App;
