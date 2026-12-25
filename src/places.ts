/** The places the menu offers, grouped by area: only the mausoleum; the park and the city are its backdrop. */
export const PLACE_GROUPS = [
  {
    name: "中山陵",
    places: [
      ["overview", "全景"],
      ["boai", "博愛坊"],
      ["gate", "陵門"],
      ["stele", "碑亭"],
      ["stairs", "長階仰望"],
      ["hall", "祭堂"],
      ["hallInside", "祭堂內部"],
      ["tomb", "墓室"],
    ],
  },
] as const;

export type DetailView = (typeof PLACE_GROUPS)[number]["places"][number][0];
export const PLACE_LABEL = Object.fromEntries(
  PLACE_GROUPS.flatMap((g) => g.places.map(([id, label]) => [id, label])),
) as Record<DetailView, string>;

/** The mausoleum's places can be walked to; the others are seen from the orbiting camera. */
export const WALKABLE = new Set<DetailView>(PLACE_GROUPS[0].places.map(([id]) => id));
/** Interiors are only walked into. */
export const INTERIOR = new Set<DetailView>(["hallInside", "tomb"]);
