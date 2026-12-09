import { createRoot } from "react-dom/client";
import "./styles.css";
import { AuthenticatedApp } from "./AuthenticatedApp";
import { LanguageProvider } from "./i18n/language";

createRoot(document.getElementById("root")!).render(<LanguageProvider><AuthenticatedApp /></LanguageProvider>);
