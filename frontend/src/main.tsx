// React 19 entry point.
// Single code-based route — no file-based routing, no routeTree.gen.ts.
//
// StrictMode is intentionally OFF: in dev it double-mounts <LiveKitRoom>,
// which connects → disconnects → reconnects the user participant. The agent
// observes that disconnect and (with default close_on_disconnect=True) ends
// its session, so subsequent audio is dropped. Re-enable once we've moved
// any room lifecycle out of effects that StrictMode re-runs.
import { createRoot } from "react-dom/client";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";

import { App } from "@/App";
import "@livekit/components-styles";
import "@/styles.css";

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: App,
});

const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing #root element in index.html");

createRoot(rootEl).render(<RouterProvider router={router} />);
