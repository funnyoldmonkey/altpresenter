import "@fontsource-variable/noto-sans";
import "./styles/globals.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "@renderer/lib/i18n/i18n-provider";
import { RemoteApp } from "@renderer/remote/RemoteApp";

const container = document.getElementById("root");
if (!container) throw new Error("#root element not found");

createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <RemoteApp />
    </I18nProvider>
  </StrictMode>,
);
