// The customer app.
import {createRoot} from "react-dom/client";
import {useHash} from "./lib.js";
import "./theme.js";
import Customer from "./Customer.jsx";
import "./base.css";
import "./app.css";

const Root = () => <Customer hash={useHash()} />;
createRoot(document.getElementById("root")).render(<Root />);
