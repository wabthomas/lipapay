import {t} from "./i18n.js";
import "./legalart.css";

export const L = props => <path pathLength="1" className="draw" {...props} />;
export const Hero = ({kind, head, sub, label, children}) => (
  <div className={"lghero " + kind}>
    <svg viewBox="0 0 320 130" role="img" aria-label={t(label)}>{children}</svg>
    <b>{t(head)}</b><small>{t(sub)}</small>
  </div>
);
