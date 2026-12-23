/* NOTE: construction follows the three historical contracts (kept by their Chinese names, which are the sources' terms):
 *  第一部工程 (1926.1–1929 spring): sacrificial hall, tomb chamber, platforms, upper steps, retaining slopes.
 *  第二部工程 (1927.11–1929 spring): lower steps, platforms, retaining walls, drains, earthworks.
 *  第三部工程 (1929.8–1931): archway, gate, stele pavilion, enclosure wall, guard rooms.
 * The rows of cedar and juniper along the tomb road (墓道) close the sequence.
 * After it the park round the tomb fills in, 1932–37 (陵園建設): pavilions, the 音樂台, the memorial cemetery at
 * 靈谷寺, 美齡宮 and the observatory.
 *
 * Two scales. Build progress (`T`, `progressOfYear`, every `aBuild` start) runs 0 to 1 over 1926–31 and on to
 * END for 1937. The page's progress (slider, playback, `STAGES`, ticks) runs 0 to 1 over the whole: `toBuild`
 * converts, and the scene sets the shaders' uniform from it. */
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

/** Build progress at the end of 民國二十六年 (1937). */
export const END = 1.28;
/** The page's progress (0..1) as build progress (0..END). */
export const toBuild = (p: number) => p * END;

export type Stage = {
  /** Progress at which this stage ends. */
  end: number;
  phase: string;
  /** Date in Republican-era Chinese numerals. */
  date: string;
  note: string;
};

const BUILD_STAGES: Stage[] = [
  { end: 0.078, phase: "第一部工程", date: "民國十五年一月", note: "平台與石坡" },
  { end: 0.255, phase: "第一部工程", date: "民國十五年至十八年", note: "墓室與祭堂石牆" },
  { end: 0.43, phase: "第一部工程", date: "民國十五年至十八年", note: "斗拱與重檐" },
  { end: 0.5, phase: "第一部工程", date: "民國十五年至十八年", note: "祭堂內部與坐像" },
  { end: 0.645, phase: "第二部工程", date: "民國十六年十一月", note: "石階、平台與護壁" },
  { end: 0.68, phase: "奉安大典", date: "民國十八年六月一日", note: "移靈入墓" },
  { end: 0.76, phase: "第三部工程", date: "民國十八年八月", note: "陵門" },
  { end: 0.875, phase: "第三部工程", date: "民國十八年至二十年", note: "碑亭與墓碑" },
  { end: 0.945, phase: "第三部工程", date: "民國十八年至二十年", note: "博愛坊與圍牆" },
  { end: 0.995, phase: "第三部工程", date: "民國二十年", note: "墓道與雪松、檜柏" },
  { end: 1.012, phase: "陵墓竣工", date: "民國二十年", note: "陵墓告成" },
  { end: 1.051, phase: "陵園建設", date: "民國二十一年", note: "仰止亭與紅山門" },
  { end: 1.102, phase: "陵園建設", date: "民國二十二年", note: "音樂台、行健亭與靈谷塔" },
  { end: 1.153, phase: "陵園建設", date: "民國二十三年", note: "光華亭、美齡宮與天文台" },
  { end: 1.27, phase: "陵園建設", date: "民國二十四年至二十六年", note: "藏經樓" },
  { end: END, phase: "全部竣工", date: "民國二十六年", note: "陵園告成" },
];
export const STAGES: Stage[] = BUILD_STAGES.map((s) => ({ ...s, end: s.end / END }));

/** Real calendar time is mapped onto progress piecewise; the build is not uniform in time. */
const ANCHORS: [number, number][] = [
  [1926, 0],
  [1927.83, 0.5],
  [1929.42, 0.68],
  [1929.67, 0.69],
  [1932, 1],
  [1937.5, END],
];
export const progressOfYear = (year: number) => {
  for (let i = 1; i < ANCHORS.length; i++) {
    const [y0, p0] = ANCHORS[i - 1],
      [y1, p1] = ANCHORS[i];
    if (year <= y1) return p0 + ((p1 - p0) * (year - y0)) / (y1 - y0);
  }
  return END;
};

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
/** One tick per Republican year, 民國十五年 (1926) to 二十六年 (1937), on the page's scale. */
export const YEAR_TICKS = NUMERALS.map((n, i) => ({
  label: i === 0 ? "民國十五年" : n,
  at: progressOfYear(1926 + i) / END,
}));
/** Marks on the timeline: the three contract starts, the state funeral and the park works. */
export const MARKS = [
  { label: "第一部", at: progressOfYear(1926) },
  { label: "第二部", at: progressOfYear(1927.83) },
  { label: "奉安", at: progressOfYear(1929.42) },
  { label: "第三部", at: progressOfYear(1929.67) },
  { label: "陵園", at: progressOfYear(1932) },
].map((m) => ({ ...m, at: m.at / END }));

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
 *   overview  .952 - 1.0
 *   park      1.015 - END   (the slope from the south: everything built 1932–37)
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
  overview: [0.952, 1],
  park: [1.015, END],
};
export const DWELL = 1,
  FLIGHT = 1.2,
  LEAD = 1,
  /** Playback seconds spent crossing the gap between two subjects. */
  GAP_SECONDS = DWELL + FLIGHT + LEAD,
  /** Playback seconds per unit of progress while something is being built. */
  BUILD_SECONDS = 44;

/** Camera state at the page's progress: shot index `from` flying to `to` (equal when holding) with eased
 * fraction t. */
export function shotAt(page: number) {
  const p = toBuild(page);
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
/** The page's progress after `seconds` of playback, and back. */
export const progressAt = (seconds: number) => lerpKey(0, 1)(seconds) / END;
export const timeAt = (page: number) => lerpKey(1, 0)(toBuild(page));
