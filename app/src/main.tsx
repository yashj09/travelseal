import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import { WalletApp } from "./wallet-app"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { SessionProvider } from "@/lib/session"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="light" storageKey="travelseal-theme">
      <SessionProvider>
        <WalletApp />
      </SessionProvider>
    </ThemeProvider>
  </StrictMode>
)
