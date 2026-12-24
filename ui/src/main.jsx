// The offline demo only: the customer app and the portals in one file. The real app and the
// administrator page are built from entry-app.jsx and entry-admin.jsx.
import {useEffect} from "react";
import {createRoot} from "react-dom/client";
import {offline, useHash} from "./lib.js";
import Customer from "./Customer.jsx";
import Portal from "./Portal.jsx";
import "./base.css";
import "./app.css";

function App() {
  const hash = useHash(), portal = offline() && hash.split("/")[0] === "portal";
  useEffect(() => { document.title = portal ? "LIPAPay portals" : "LIPAPay" }, [portal]);
  return portal ? <Portal hash={hash} /> : <Customer hash={hash} />;
}

createRoot(document.getElementById("root")).render(<App />);
