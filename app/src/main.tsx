import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { Customer } from "./customer"
import { PayWallet } from "./pay-wallet"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { SessionProvider } from "@/lib/session"

const path = location.pathname.replace(/\/$/, "")

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <SessionProvider>
        {path === "/pay-wallet" ? <PayWallet /> : path === "" || path === "/demo" ? <Customer home={path === ""} /> : <App />}
      </SessionProvider>
    </ThemeProvider>
  </StrictMode>
)
