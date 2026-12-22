import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./i18n";
import "./styles/base.css";
import "./styles/app.css";
import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Pitot Console root element is missing");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
