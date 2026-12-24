import "./globals.css";
import { QueryProvider } from "@/lib/query/QueryProvider";
import { Toaster } from "@/components/ui/sonner";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { ChildModeGuard } from "@/components/kids/ChildModeGuard";

// Review #13: no web fonts - the app uses the native system font stack defined in globals.css.

// TASK 22, Part 0: this is now the CUSTOMER-facing app's root metadata —
// the merchant Business app (relocated to /business) carries its own
// "Localgifts Business" metadata in src/app/business/layout.js. LocalGifts
// User 1.0 spec's own "Required outcome" line: no visible Locals Choice
// branding anywhere in this app.
export const metadata = {
  title: "LocalGifts",
  description: "Discover, personalise and send a local gift.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      // The theme script below may add `dark` to <html> before React hydrates (consumer Light/Dark, lib/theme.js).
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <QueryProvider>
          {/* LocalGifts for Kids phase 2: while the device is in child mode only /kids/** renders (every other route goes to /kids). */}
          <ChildModeGuard>{children}</ChildModeGuard>
        </QueryProvider>
        {/* Shadcn's Sonner-based Toaster (direct user request, 2026-09-07:
            "show the error in a toaster") — mounted once, globally, here
            in the root layout (shared by both the customer app and the
            relocated /business tree) rather than per-page, so any screen
            can call `toast.error(...)` (from `sonner`) without needing to
            mount its own instance. */}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
