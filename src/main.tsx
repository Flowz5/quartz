import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initAuth } from "./account/auth-store";
import { initNotes } from "./notes/init";
import "./styles/theme.css";

initAuth();
initNotes();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
