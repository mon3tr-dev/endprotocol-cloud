import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HeroUIProvider, ToastProvider } from "@heroui/react";
import App from "./App";
import { ThemeModeProvider } from "./ThemeModeContext";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("Root element not found");

createRoot(container).render(
  <StrictMode>
    <ThemeModeProvider>
      <HeroUIProvider>
        <ToastProvider
          placement="bottom-right"
          toastOffset={20}
          toastProps={{
            timeout: 4200,
            variant: "flat",
          }}
        />
        <App />
      </HeroUIProvider>
    </ThemeModeProvider>
  </StrictMode>,
);
