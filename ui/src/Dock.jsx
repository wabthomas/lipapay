// The profile picture follows the scroll: it shrinks and settles at the top-left of the title bar, and goes back on the way down.
import {useLayoutEffect, useRef} from "react";

const SIZE = 40;
export default function Dock({photo, children}) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current, view = document.getElementById("view"), bar = el.closest(".topbar"), title = bar.querySelector("h1, h2");
    const place = () => {
      const from = photo.current;
      if (!from) return;
      // short pages still finish the move within whatever they can scroll
      const room = view.scrollHeight - view.clientHeight, travel = Math.max(40, Math.min(130, room));
      const linear = Math.min(1, Math.max(0, view.scrollTop / travel)), p = linear * linear * (3 - 2 * linear);
      from.style.visibility = p ? "hidden" : "";
      el.style.display = p ? "grid" : "none";
      title.style.marginLeft = `${(SIZE + 8) * p}px`;
      if (!p) return;
      const a = from.getBoundingClientRect(), b = bar.getBoundingClientRect();
      const slot = title.offsetLeft - (SIZE + 8) * p, x = a.left - b.left, y = a.top - b.top, size = a.width + (SIZE - a.width) * p;
      Object.assign(el.style, {width: `${size}px`, height: `${size}px`, left: `${x + (slot - x) * p}px`, top: `${y + ((b.height - SIZE) / 2 - y) * p}px`});
      el.dataset.docked = p === 1 ? "yes" : "no";
    };
    place();
    view.addEventListener("scroll", place, {passive: true});
    window.addEventListener("resize", place);
    return () => { view.removeEventListener("scroll", place); window.removeEventListener("resize", place); title.style.marginLeft = ""; if (photo.current) photo.current.style.visibility = "" };
  });
  return <button type="button" ref={ref} className="dock" data-dock="" aria-label="Back to top" onClick={() => document.getElementById("view").scrollTo({top: 0, behavior: "smooth"})}>{children}</button>;
}
