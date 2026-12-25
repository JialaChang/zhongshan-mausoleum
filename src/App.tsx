import { useCallback, useEffect, useRef, useState } from "react";
import MausoleumScene, { type Mode } from "./MausoleumScene";
import { INTERIOR, PLACE_GROUPS, PLACE_LABEL, WALKABLE, type DetailView } from "./places";
import Loader from "./ui/Loader";
import Joystick from "./ui/Joystick";
import {
  DURATION,
  END,
  MARKS,
  STAGES,
  YEAR_TICKS,
  progressAt,
  progressOfYear,
  timeAt,
} from "./heritage/timeline";

/** Closes the place menu on a press outside it or on Escape. */
function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [ref, open, close]);
}

// A #cam=... link frames a fixed spot, a #walk=... link stands there on foot; both show the site finished.
const camLink = /^#cam=/.test(location.hash),
  walkLink = /^#walk=/.test(location.hash),
  fixed = camLink || walkLink;
/** The construction plays as an intro on the first visit only; later visits start on foot. */
const INTRO_KEY = "zsl-intro-seen";
const seen = (() => {
  try {
    return localStorage.getItem(INTRO_KEY) !== null;
  } catch {
    return false;
  }
})();
/** `?t=<year>` (for checking) opens paused at that year, from the orbit. */
const tYear = Number(new URLSearchParams(location.search).get("t")) || 0;
const intro0 = !fixed && !seen && !tYear;
const coarse = window.matchMedia("(pointer: coarse)").matches;
const markSeen = () => {
  try {
    localStorage.setItem(INTRO_KEY, "1");
  } catch {
    /* private mode: the intro plays again next time */
  }
};

export default function App() {
  // Progress here is the UI's 0–1 over 1926–37; the scene and the timeline's own figures use build progress
  // (progress × END, where 1 is the mausoleum finished in 1931).
  const [progress, setProgress] = useState(
      tYear ? Math.min(1, progressOfYear(tYear) / END) : intro0 ? 0 : 1,
    ),
    [playing, setPlaying] = useState(intro0),
    [intro, setIntro] = useState(intro0),
    [mode, setMode] = useState<Mode>(camLink || intro0 || tYear ? "orbit" : "walk"),
    [hint, setHint] = useState(false);
  const [ready, setReady] = useState(false),
    [loaded, setLoaded] = useState(0),
    [view, setView] = useState<DetailView>("overview"),
    [follow, setFollow] = useState(intro0);
  const started = useRef(0),
    stick = useRef({ x: 0, y: 0 });
  const [menu, setMenu] = useState(false),
    menuRef = useRef<HTMLDivElement>(null),
    closeMenu = useCallback(() => setMenu(false), []);
  useDismiss(menuRef, menu, closeMenu);
  const onReady = useCallback(() => {
    started.current = performance.now();
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || !playing) return;
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = (now - started.current) / 1000;
      const next = elapsed >= DURATION ? 1 : Math.min(1, progressAt(elapsed) / END);
      setProgress(next);
      if (next === 1) {
        setPlaying(false);
        setIntro((was) => {
          if (was) endIntro();
          return false;
        });
      } else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ready, playing]);
  // The intro ends, played through or skipped: come down to the archway on foot.
  const endIntro = useCallback(() => {
    markSeen();
    setFollow(false);
    setView("overview");
    setMode("walk");
  }, []);
  // The first time on foot, a line on how to move.
  const hinted = useRef(false);
  useEffect(() => {
    if (!ready || mode !== "walk" || hinted.current) return;
    hinted.current = true;
    setHint(true);
    const t = setTimeout(() => setHint(false), 6000);
    return () => clearTimeout(t);
  }, [ready, mode]);
  const skip = () => {
    setIntro(false);
    seek(1);
    setPlaying(false);
    endIntro();
  };
  const seek = useCallback((p: number) => {
    const next = Math.max(0, Math.min(1, p));
    started.current = performance.now() - timeAt(next * END) * 1000;
    setProgress(next);
  }, []);
  const replay = () => {
    setMode("orbit");
    setView("overview");
    setFollow(true);
    seek(0);
    setPlaying(true);
  };
  const toggle = () => {
    seek(progress === 1 ? 0 : progress);
    setPlaying(progress === 1 || !playing);
  };
  const toggleFollow = () => {
    if (!follow) {
      setMode("orbit");
      setView("overview");
    }
    setFollow(!follow);
  };
  // Taking the camera during the intro ends it there.
  const leaveIntro = () => {
    if (!intro) return;
    setIntro(false);
    markSeen();
  };
  const toggleMode = () => {
    leaveIntro();
    setFollow(false);
    if (mode === "walk") {
      setMode("orbit");
      if (INTERIOR.has(view)) setView("overview");
    } else {
      setMode("walk");
      if (!WALKABLE.has(view)) setView("overview");
    }
  };
  const detail = (v: DetailView) => {
    leaveIntro();
    setView(v);
    setFollow(false);
    // Interiors are walked into; places off the mausoleum are seen from the orbit.
    if (INTERIOR.has(v)) setMode("walk");
    else if (!WALKABLE.has(v)) setMode("orbit");
    if (v !== "overview") {
      seek(1);
      setPlaying(false);
    }
  };
  const stage = STAGES.find((s) => progress * END < s.end) ?? STAGES[STAGES.length - 1];
  return (
    <main className="print">
      <div className="frame">
        <section className="stage">
          <MausoleumScene
            progress={progress}
            mode={mode}
            stick={stick.current}
            view={view}
            follow={follow}
            onReady={onReady}
            onUserCamera={() => setFollow(false)}
            onLoadProgress={setLoaded}
          />
          {intro && ready && (
            <button className="skip" onClick={skip}>
              跳過
            </button>
          )}
          {hint && (
            <p className="walk-hint" role="status">
              {coarse
                ? "左下搖桿移動・右側拖曳轉頭"
                : "WASD 移動・拖曳轉頭・點一下鎖定滑鼠・Shift 快走"}
            </p>
          )}
          {coarse && mode === "walk" && ready && <Joystick value={stick.current} />}
          <div className="places" ref={menuRef}>
            {menu && (
              <nav className="places-panel" aria-label="地點">
                {PLACE_GROUPS.map((g) => (
                  <section key={g.name}>
                    <h2>{g.name}</h2>
                    {g.places.map(([id, label]) => (
                      <button
                        key={id}
                        aria-pressed={view === id && !follow}
                        onClick={() => {
                          detail(id);
                          setMenu(false);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </section>
                ))}
              </nav>
            )}
            <button
              className="places-toggle"
              disabled={!ready}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <span>地點</span>
              {follow ? "隨工鏡頭" : PLACE_LABEL[view]}
              <i aria-hidden="true">{menu ? "▴" : "▾"}</i>
            </button>
          </div>
        </section>
        <aside className="masthead">
          <img
            className="seal"
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width="48"
            height="48"
          />
          <h1>
            中山陵<em>拾級而上</em>
          </h1>
          <div className="caption" aria-live="polite">
            <strong>{stage.phase}</strong>
            <span className="date">{stage.date}</span>
            <span className="note">{stage.note}</span>
          </div>
          <div className="actions">
            <button className="text-button" disabled={!ready} onClick={replay}>
              重新建造
            </button>
            <a
              className="source"
              aria-label="GitHub"
              title="GitHub"
              href="https://github.com/JialaChang/zhongshan-mausoleum"
              target="_blank"
              rel="noreferrer"
            >
              <svg
                viewBox="0 0 16 16"
                width="17"
                height="17"
                aria-hidden="true"
                fill="currentColor"
              >
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
              </svg>
            </a>
          </div>
        </aside>
        <footer>
          <button
            className="play"
            disabled={!ready}
            onClick={toggle}
            aria-label={playing ? "暫停" : "播放"}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="currentColor">
              {playing ? (
                <path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z" />
              ) : (
                <path d="M4 1.8v12.4L14 8z" />
              )}
            </svg>
          </button>
          <button className="follow" disabled={!ready} aria-pressed={follow} onClick={toggleFollow}>
            隨工鏡頭
          </button>
          <button
            className="follow"
            disabled={!ready}
            aria-pressed={mode === "walk"}
            onClick={toggleMode}
          >
            步行
          </button>
          <div className="timeline">
            <div className="rule">
              <span className="fill" style={{ width: `${progress * 100}%` }} />
              {MARKS.map((m) => (
                <i key={m.label} className="mark" style={{ left: `${m.at * 100}%` }}>
                  <u>{m.label}</u>
                </i>
              ))}
              {YEAR_TICKS.map((t) => (
                <b
                  key={t.label}
                  className="tick"
                  data-label={t.label}
                  style={{ left: `${t.at * 100}%` }}
                />
              ))}
            </div>
            <input
              aria-label="施工進度"
              disabled={!ready}
              type="range"
              min="0"
              max="1000"
              value={Math.round(progress * 1000)}
              onChange={(e) => seek(Number(e.target.value) / 1000)}
            />
          </div>
        </footer>
      </div>
      <Loader progress={loaded} done={ready} />
    </main>
  );
}
