"use client";

import "./globals.css";
import RouteErrorFallback from "@/components/admin/RouteErrorFallback";

// Last-resort boundary for a crash in the root layout itself (providers,
// auth) — replaces the whole document, so it renders its own <html>/<body>.
export default function GlobalError(props) {
  return (
    <html lang="en">
      <body className="bg-background text-foreground">
        <RouteErrorFallback {...props} />
      </body>
    </html>
  );
}
