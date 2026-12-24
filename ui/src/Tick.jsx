import "./tick.css";

// A circle that draws itself, then a check mark. Mounting it plays the animation.
export default function Tick({size = 56}) {
  return (
    <svg className="tick" width={size} height={size} viewBox="0 0 52 52" aria-hidden="true">
      <circle className="halo" cx="26" cy="26" r="23" />
      <circle pathLength="1" cx="26" cy="26" r="23" />
      <path pathLength="1" d="M15 27l7 7 15-16" />
    </svg>
  );
}
