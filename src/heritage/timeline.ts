/* NOTE: construction follows the three historical contracts (kept by their Chinese names, which are the sources' terms):
 *  第一部工程 (1926.1–1929 spring): sacrificial hall, tomb chamber, platforms, upper steps, retaining slopes.
 *  第二部工程 (1927.11–1929 spring): lower steps, platforms, retaining walls, drains, earthworks.
 *  第三部工程 (1929.8–1931): archway, gate, stele pavilion, enclosure wall, guard rooms.
 * The rows of juniper along the tomb road (墓道) close the sequence. */
export const T = {
  hallBase: 0.02,
  topFlights: 0.045,
  tomb: 0.08,
  hallWalls: 0.106,
  hallCols: 0.126,
  hallBrackets: 0.255,
  hallPent: 0.285,
  hallUpper: 0.31,
  hallRoof: 0.37,
  hallInterior: 0.43,
  hallDetail: 0.455,
  statue: 0.47,
  phase2: 0.51,
  phase2End: 0.635,
  plaza: 0.68,
  gate: 0.69,
  pavilion: 0.785,
  boaiSite: 0.897,
  boai: 0.905,
  stele: 0.885,
  walls: 0.935,
  houses: 0.945,
  mudao: 0.952,
  trees: 0.957,
};

/** Real calendar time is mapped onto progress piecewise; the build is not uniform in time. */
const ANCHORS: [number, number][] = [
  [1926, 0],
  [1927.83, 0.5],
  [1929.42, 0.68],
  [1929.67, 0.69],
  [1932, 1],
  // 1931–37: the park round the mausoleum (陵園建設), up to the war.
  [1937.5, 1.25],
];
/** Build progress at the end of the timeline: 1 is the mausoleum finished (1931), END the park in 1937. The UI
 * works in END's fraction (0–1); the scene multiplies back. */
export const END = 1.25;
export const progressOfYear = (year: number) => {
  for (let i = 1; i < ANCHORS.length; i++) {
    const [y0, p0] = ANCHORS[i - 1],
      [y1, p1] = ANCHORS[i];
    if (year <= y1) return p0 + ((p1 - p0) * (year - y0)) / (y1 - y0);
  }
  return 1;
};

export type Stage = {
  /** Progress at which this stage ends. */
  end: number;
  phase: string;
  /** Date in Republican-era Chinese numerals. */
  date: string;
  note: string;
};

export const STAGES: Stage[] = [
  { end: 0.078, phase: "第一部工程", date: "民國十五年一月", note: "平台與石坡" },
  { end: 0.255, phase: "第一部工程", date: "民國十五年至十八年", note: "墓室與祭堂石牆" },
  { end: 0.43, phase: "第一部工程", date: "民國十五年至十八年", note: "斗拱與重檐" },
  { end: 0.5, phase: "第一部工程", date: "民國十五年至十八年", note: "祭堂內部與坐像" },
  { end: 0.645, phase: "第二部工程", date: "民國十六年十一月", note: "石階、平台與護壁" },
  { end: 0.68, phase: "奉安大典", date: "民國十八年六月一日", note: "移靈入墓" },
  { end: 0.76, phase: "第三部工程", date: "民國十八年八月", note: "陵門" },
  { end: 0.875, phase: "第三部工程", date: "民國十八年至二十年", note: "碑亭與墓碑" },
  { end: 0.945, phase: "第三部工程", date: "民國十八年至二十年", note: "博愛坊與圍牆" },
  { end: 0.995, phase: "第三部工程", date: "民國二十年", note: "墓道與檜柏" },
  { end: 1.0001, phase: "全部竣工", date: "民國二十年", note: "中山陵告成" },
  {
    end: progressOfYear(1933.9),
    phase: "陵園建設",
    date: "民國二十一年至二十二年",
    note: "靈谷塔與音樂台",
  },
  {
    end: progressOfYear(1936.9),
    phase: "陵園建設",
    date: "民國二十三年至二十五年",
    note: "美齡宮與藏經樓",
  },
  { end: END + 1, phase: "陵園告成", date: "民國二十六年", note: "抗戰前夕" },
];

const NUMERALS = [
  "十五",
  "十六",
  "十七",
  "十八",
  "十九",
  "二十",
  "廿一",
  "廿二",
  "廿三",
  "廿四",
  "廿五",
  "廿六",
];
/** One tick per Republican year, 民國十五年 (1926) to 二十六年 (1937); `at` in the UI's 0–1. */
export const YEAR_TICKS = NUMERALS.map((n, i) => ({
  label: i === 0 ? `民國${n}年` : i === NUMERALS.length - 1 ? "廿六年" : n,
  at: progressOfYear(1926 + i) / END,
}));
/** Marks on the timeline: the three contract starts, the state funeral, and the park; `at` in the UI's 0–1. */
export const MARKS = [
  { label: "第一部", at: progressOfYear(1926) / END },
  { label: "第二部", at: progressOfYear(1927.83) / END },
  { label: "奉安", at: progressOfYear(1929.42) / END },
  { label: "第三部", at: progressOfYear(1929.67) / END },
  { label: "陵園", at: 1 / END },
];

/**
 * The playback schedule. Each shot has a subject; `start` is when its first part rises and `end` when its
 * last part has finished (read from the baked `aBuild` data). Between two subjects the camera dwells on the
 * finished one, flies, and arrives a second before the next begins, so nothing is ever built mid-flight.
 *
 *   shot      subject builds   transition (s)   arrives before start
 *   base      .02  - .10
 *   hall      .106 - .493      1.0 dwell, 1.2 fly, 1.0 lead
 *   stairs    .51  - .64       (same for every change of shot)
 *   gate      .68  - .76
 *   pavilion  .783 - .875
 *   boai      .891 - .945
 *   overview  .952 - .995
 *   park      1.0  - END   the park's buildings by year, trees growing, seen from above
 */
export const SHOT_KEYS = [
  "base",
  "hall",
  "stairs",
  "gate",
  "pavilion",
  "boai",
  "overview",
  "park",
] as const;
export type ShotKey = (typeof SHOT_KEYS)[number];
export const SUBJECTS: Record<ShotKey, [number, number]> = {
  base: [0.02, 0.1],
  hall: [0.106, 0.493],
  stairs: [0.51, 0.64],
  gate: [0.68, 0.76],
  pavilion: [0.783, 0.875],
  boai: [0.891, 0.945],
  overview: [0.952, 0.995],
  park: [1, END],
};
export const DWELL = 1,
  FLIGHT = 1.2,
  LEAD = 1,
  /** Playback seconds spent crossing the gap between two subjects. */
  GAP_SECONDS = DWELL + FLIGHT + LEAD,
  /** Playback seconds per unit of progress while something is being built. */
  BUILD_SECONDS = 44;

/** Camera state at progress p: shot index `from` flying to `to` (equal when holding) with eased fraction t. */
export function shotAt(p: number) {
  let k = 0;
  while (k < SHOT_KEYS.length - 1 && p >= SUBJECTS[SHOT_KEYS[k + 1]][0]) k++;
  const next = k + 1;
  if (next >= SHOT_KEYS.length) return { from: k, to: k, t: 0 };
  const g0 = SUBJECTS[SHOT_KEYS[k]][1],
    g1 = SUBJECTS[SHOT_KEYS[next]][0];
  const f = (p - g0) / (g1 - g0);
  const x = Math.min(1, Math.max(0, (f * GAP_SECONDS - DWELL) / FLIGHT));
  return { from: k, to: next, t: x * x * (3 - 2 * x) };
}

/** Playback clock: progress is piecewise linear in seconds, quick-passing the gaps between subjects. */
const CLOCK: [number, number][] = [[0, 0]];
{
  let t = 0;
  let p = 0;
  SHOT_KEYS.forEach((key, i) => {
    const [, end] = SUBJECTS[key];
    t += (end - p) * BUILD_SECONDS;
    p = end;
    CLOCK.push([t, p]);
    const next = SHOT_KEYS[i + 1];
    if (next) {
      t += GAP_SECONDS;
      p = SUBJECTS[next][0];
      CLOCK.push([t, p]);
    }
  });
}
export const DURATION = CLOCK[CLOCK.length - 1][0];
const lerpKey = (from: 0 | 1, to: 0 | 1) => (x: number) => {
  for (let i = 1; i < CLOCK.length; i++) {
    const a = CLOCK[i - 1],
      b = CLOCK[i];
    if (x <= b[from] || i === CLOCK.length - 1) {
      const span = b[from] - a[from];
      return a[to] + (span > 0 ? ((x - a[from]) / span) * (b[to] - a[to]) : 0);
    }
  }
  return 0;
};
export const progressAt = lerpKey(0, 1);
export const timeAt = lerpKey(1, 0);
