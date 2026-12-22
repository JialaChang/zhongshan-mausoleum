import { useEffect, useState } from "react";

type Props = { progress: number; done: boolean };

/** Paper loading screen: the mark is stamped in and a vermilion line is drawn as real loading proceeds. */
export default function Loader({ progress, done }: Props) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setGone(true), reduced ? 0 : 700);
    return () => clearTimeout(timer);
  }, [done]);
  if (gone) return null;
  return (
    <div className={`loader${done ? " loader-done" : ""}`} role="status" aria-label="載入中">
      <img className="loader-seal" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
      <h1>中山陵 · 拾級而上</h1>
      <div className="loader-rule">
        <span style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress))})` }} />
      </div>
    </div>
  );
}
