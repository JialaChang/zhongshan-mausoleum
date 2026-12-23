/** The places the menu offers, grouped by area. The first group is the mausoleum itself. */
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
  {
    name: "陵園",
    places: [
      ["park", "陵園全景"],
      ["yinyuetai", "音樂台"],
      ["guanghuating", "光華亭"],
      ["meilinggong", "美齡宮"],
    ],
  },
  {
    name: "明孝陵",
    places: [
      ["shendao", "石象路"],
      ["sifangcheng", "四方城"],
      ["minglou", "方城明樓"],
    ],
  },
  { name: "靈谷寺", places: [["linggu", "無梁殿與靈谷塔"]] },
  {
    name: "城垣",
    places: [
      ["cityview", "眺望城區"],
      ["zhongshanmen", "中山門"],
      ["yijiangmen", "挹江門"],
    ],
  },
] as const;

export type DetailView = (typeof PLACE_GROUPS)[number]["places"][number][0];
export const PLACE_LABEL = Object.fromEntries(
  PLACE_GROUPS.flatMap((g) => g.places.map(([id, label]) => [id, label])),
) as Record<DetailView, string>;
