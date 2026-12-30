import "@fontsource-variable/plus-jakarta-sans";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { keepData } from "./db";
import "./style.css";

keepData();
createRoot(document.getElementById("root")!).render(<App />);
