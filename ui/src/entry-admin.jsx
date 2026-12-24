// The administrator page (merchants and agents sign in here too).
import {createRoot} from "react-dom/client";
import {useHash} from "./lib.js";
import "./theme.js";
import Portal from "./Portal.jsx";
import "./base.css";
import "./app.css";

const Root = () => <Portal hash={useHash()} />;
createRoot(document.getElementById("root")).render(<Root />);
