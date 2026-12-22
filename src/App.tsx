import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import i18n from "@/i18n";
import { router } from "@/router";
import { SessionProvider } from "@/session/SessionProvider";
import { TimeRangeProvider } from "@/session/TimeRangeProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { ThemeProvider } from "@/theme/ThemeProvider";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

export default function App() {
  return (
    <ThemeProvider>
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <TimeRangeProvider>
              <ToastProvider>
                <RouterProvider router={router} />
              </ToastProvider>
            </TimeRangeProvider>
          </SessionProvider>
        </QueryClientProvider>
      </I18nextProvider>
    </ThemeProvider>
  );
}
