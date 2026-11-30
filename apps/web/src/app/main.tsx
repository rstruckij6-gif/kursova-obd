import { createRoot } from "react-dom/client";
import { applyTheme } from "../shared/lib";
import { App } from "./App";
import "./base.css";
import "./site.css";
import "./workspace.css";
import "./product.css";

applyTheme();
const root = document.getElementById("root");
if (!root) throw new Error("Кореневий елемент відсутній");
createRoot(root).render(<App />);
