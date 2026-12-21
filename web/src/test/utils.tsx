import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../components/feedback/Toast";
import { resetMockDb } from "../api";

// Fresh storage and a fresh mock db for each test.
export const resetMock = () => {
  localStorage.clear();
  resetMockDb();
};

export const renderApp = (ui: ReactElement, route = "/") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
};
