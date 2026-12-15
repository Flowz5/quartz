import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initAuth } from "./account/auth-store";
import { initNotes } from "./notes/init";
import { initAgenda } from "./agenda/init";
import { initGithub } from "./projects/github-store";
import "./styles/theme.css";

initAuth();
initNotes();
initAgenda();
initGithub();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
