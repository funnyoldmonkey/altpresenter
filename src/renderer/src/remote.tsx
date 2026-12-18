import "@fontsource-variable/noto-sans";
import "./styles/globals.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "@renderer/lib/i18n/i18n-provider";
import { RemoteApp } from "@renderer/remote/RemoteApp";
import { TeamApp } from "@renderer/remote/team/TeamApp";
import { isTeamPage } from "@renderer/remote/team/team-client";

const container = document.getElementById("root");
if (!container) throw new Error("#root element not found");

// A phone paired with the Worship Team's QR code gets the team's chords and nothing else (owner, 2026-12-18).
createRoot(container).render(
  <StrictMode>
    <I18nProvider>{isTeamPage() ? <TeamApp /> : <RemoteApp />}</I18nProvider>
  </StrictMode>,
);
