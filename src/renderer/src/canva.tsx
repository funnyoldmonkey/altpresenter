import "@fontsource-variable/noto-sans/wdth.css";
import "./styles/globals.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installDropGuard } from "@renderer/lib/drop-guard";
import { LocaleProvider } from "@renderer/lib/i18n/locale-provider";
import { CanvaApp } from "@renderer/canva/CanvaApp";

installDropGuard();

const container = document.getElementById("root");
if (!container) throw new Error("#root element not found");

createRoot(container).render(
  <StrictMode>
    <LocaleProvider>
      <CanvaApp />
    </LocaleProvider>
  </StrictMode>,
);
