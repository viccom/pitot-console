import { HttpAgent } from "@ag-ui/client";
import { pitotFetch } from "./client";

export function createAgent(threadId: string): HttpAgent {
  return new HttpAgent({
    url: "/api/agent/runs",
    threadId,
    fetch: (url, init) => pitotFetch(url, init),
  });
}
