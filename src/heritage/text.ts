import articles from "./jianguo.txt?raw";
import * as THREE from "three";

/* Painted and inscribed surfaces: plaques, stele text, ceilings, mosaics and bronze lattice.
 * Characters are typeset in serif and 楷書 faces, not the original calligraphy. */
export const FONT =
  '"Noto Serif TC","Songti TC","Noto Serif CJK TC","Source Han Serif TC","PMingLiU","MingLiU",serif';
/** Brush-like 楷書 for the wall inscriptions, nearer to Sun Yat-sen's own hand than the serif face. */
export const KAI = `"LXGW WenKai TC","BiauKai","DFKai-SB","Kaiti TC","KaiTi",${FONT}`;
const ARTICLES = articles.trim().split(/\r?\n/);
// 總理遺囑 (1925). On the north wall in 1931, in 胡漢民's hand; the other two north-wall texts were ground off later
// and are not reproduced.
const TESTAMENT = [
  "余致力國民革命，凡四十年，其目的在求中國之自由平等。積四十年之經驗，深知欲達到此目的，必須喚起民眾，及聯合世界上以平等待我之民族，共同奮鬥。",
  "現在革命尚未成功，凡我同志，務須依照余所著建國方略、建國大綱、三民主義及第一次全國代表大會宣言，繼續努力，以求貫徹。最近主張開國民會議及廢除不平等條約，尤須於最短期間促其實現。是所至囑！",
  "孫文　三月十一日補簽",
];

const GOLD_CHARS =
  "博愛天下爲公民族權生地正氣浩長存中國黨葬總理孫先於此華十八年六月一日國民政府建大綱之墓";

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
type Spec = {
  w: number;
  h: number;
  draw: Draw;
  clean?: Draw;
  params?: THREE.MeshStandardMaterialParameters;
  repeat?: [number, number];
  img?: string;
  /** For a transparent `img`: what to paint under it once it has loaded. */
  under?: Draw;
};

function goldChar(c: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number) {
  c.font = `900 ${size}px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "rgba(35,25,8,.55)";
  c.fillText(ch, x + size * 0.035, y + size * 0.045);
  const g = c.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, "#f6dc8a");
  g.addColorStop(0.5, "#c4943a");
  g.addColorStop(1, "#ecc96a");
  c.fillStyle = g;
  c.fillText(ch, x, y);
}
function stoneGround(c: CanvasRenderingContext2D, w: number, h: number, base: string, seed = 7) {
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < (w * h) / 60; i++) {
    c.fillStyle =
      r() > 0.5 ? `rgba(60,55,45,${0.04 + r() * 0.1})` : `rgba(255,250,235,${0.04 + r() * 0.1})`;
    c.fillRect(r() * w, r() * h, 1.2, 1.2);
  }
}
function frameLines(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  inset: number,
  color: string,
  lw: number,
) {
  c.strokeStyle = color;
  c.lineWidth = lw;
  c.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
}
/** Horizontal plaque, read right to left as on the building. */
const rtl =
  (text: string, base = "#d3cbb8", frame = true): Draw =>
  (c, w, h) => {
    stoneGround(c, w, h, base);
    if (frame) {
      frameLines(c, w, h, h * 0.06, "rgba(80,70,50,.45)", h * 0.035);
      frameLines(c, w, h, h * 0.13, "rgba(255,250,235,.35)", h * 0.015);
    }
    const chars = [...text],
      n = chars.length,
      size = Math.min(h * 0.62, (w * 0.86) / n);
    chars.forEach((ch, i) => goldChar(c, ch, w - (w / n) * (i + 0.5), h * 0.52, size));
  };
/** Vertical plaque read top to bottom. */
const vertical =
  (text: string, base: string): Draw =>
  (c, w, h) => {
    stoneGround(c, w, h, base);
    frameLines(c, w, h, w * 0.07, "rgba(80,70,50,.5)", w * 0.04);
    const chars = [...text],
      n = chars.length,
      size = Math.min(w * 0.66, (h * 0.86) / n);
    chars.forEach((ch, i) => goldChar(c, ch, w / 2, h * 0.07 + ((h * 0.86) / n) * (i + 0.5), size));
  };

/** The party emblem as built into the stele, ceiling and dome: white sun with twelve rays on blue. */
export function emblem(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  blue = "#1c3f9c",
  white = "#f5f4ee",
) {
  c.fillStyle = blue;
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.fill();
  const rO = R * 0.86,
    rI = R * 0.5;
  c.fillStyle = white;
  c.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12 - Math.PI / 2,
      r = i % 2 ? rI : rO;
    const x = cx + Math.cos(a) * r,
      y = cy + Math.sin(a) * r;
    i ? c.lineTo(x, y) : c.moveTo(x, y);
  }
  c.closePath();
  c.fill();
  c.fillStyle = blue;
  c.beginPath();
  c.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = white;
  c.beginPath();
  c.arc(cx, cy, R * 0.44, 0, Math.PI * 2);
  c.fill();
}

/** Smooth the photographic stone behind gilded lettering: keep the gold sharp, replace the noisy grey ground by a clean light warm granite. */
function cleanStone(c: CanvasRenderingContext2D, w: number, h: number) {
  const src = c.getImageData(0, 0, w, h),
    d = src.data;
  const t = document.createElement("canvas");
  t.width = (w / 3) | 0;
  t.height = (h / 3) | 0;
  t.getContext("2d")!.drawImage(c.canvas, 0, 0, t.width, t.height);
  const b = document.createElement("canvas");
  b.width = w;
  b.height = h;
  const bc = b.getContext("2d")!;
  bc.imageSmoothingQuality = "high";
  bc.drawImage(t, 0, 0, w, h);
  const bl = bc.getImageData(0, 0, w, h).data;
  let sum = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 16) {
    if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 25) {
      sum += bl[i] + bl[i + 1] + bl[i + 2];
      n += 3;
    }
  }
  const mean = sum / Math.max(1, n);
  for (let i = 0; i < d.length; i += 4) {
    const sat = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    const a = Math.min(1, Math.max(0, (sat - 28) / 40)),
      l = ((bl[i] + bl[i + 1] + bl[i + 2]) / 3 - mean) * 1.7;
    const R = Math.min(255, Math.max(0, 222 + l)),
      G = Math.min(255, Math.max(0, 215 + l)),
      B = Math.min(255, Math.max(0, 199 + l));
    d[i] = R * (1 - a) + d[i] * a;
    d[i + 1] = G * (1 - a) + d[i + 1] * a;
    d[i + 2] = B * (1 - a) + d[i + 2] * a;
  }
  c.putImageData(src, 0, 0);
}

const specs: Record<string, Spec> = {
  "tex:boai": { img: "boai", w: 2048, h: 980, draw: rtl("博愛", "#dcd6c6") },
  "tex:tianxia": { img: "tianxia", w: 2048, h: 800, draw: rtl("天下爲公", "#cfc8b6") },
  "tex:minzu": { img: "minzu", w: 1024, h: 494, draw: rtl("民族") },
  "tex:minsheng": { img: "minsheng", w: 1024, h: 494, draw: rtl("民生") },
  "tex:minquan": { img: "minquan", w: 1024, h: 520, draw: rtl("民權") },
  "tex:tiandi": { img: "tiandi", w: 576, h: 1224, draw: vertical("天地正氣", "#d0c8b4") },
  "tex:haoqi": { img: "haoqi", w: 1536, h: 440, draw: rtl("浩氣長存", "#1d1e20", false) },
  "tex:stele": {
    img: "stele",
    w: 1024,
    h: 2048,
    clean: cleanStone,
    draw: (c, w, h) => {
      stoneGround(c, w, h, "#c3bdb0", 11);
      c.strokeStyle = "rgba(90,85,70,.35)";
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(w * 0.07, 0);
      c.lineTo(w * 0.07, h);
      c.moveTo(w * 0.93, 0);
      c.lineTo(w * 0.93, h);
      c.stroke();
      const big = h / 8.6;
      [..."中國國民黨葬"].forEach((ch, i) =>
        goldChar(c, ch, w * 0.74, h * 0.07 + big * (i + 0.5), big * 0.92),
      );
      [..."總理孫先生於此"].forEach((ch, i) =>
        goldChar(c, ch, w * 0.48, h * 0.07 + big * (i + 1.3), big * 0.92),
      );
      const sm = h / 17;
      [..."中華民國十八年六月一日"].forEach((ch, i) =>
        goldChar(c, ch, w * 0.22, h * 0.08 + big + sm * (i + 0.5), sm * 0.86),
      );
    },
  },
  // NOTE: 斗式藻井 (stepped caisson ceiling): orange-red panels in a gilt grid round a flat blue emblem centre.
  "tex:coffers": {
    w: 512,
    h: 512,
    repeat: [1, 1],
    draw: (c, w, h) => {
      c.fillStyle = "#c8a458";
      c.fillRect(0, 0, w, h);
      const n = 4,
        cw = w / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const x = i * cw,
            y = j * cw;
          c.fillStyle = "#3c6b7a";
          c.fillRect(x + 5, y + 5, cw - 10, cw - 10);
          c.fillStyle = "#d4562f";
          c.fillRect(x + cw * 0.17, y + cw * 0.17, cw * 0.66, cw * 0.66);
          c.strokeStyle = "#f0cf73";
          c.lineWidth = 3;
          c.strokeRect(x + cw * 0.17, y + cw * 0.17, cw * 0.66, cw * 0.66);
          c.fillStyle = "#f2d27a";
          for (const [dx, dy] of [
            [0.1, 0.1],
            [0.9, 0.1],
            [0.1, 0.9],
            [0.9, 0.9],
          ]) {
            c.beginPath();
            c.arc(x + cw * dx, y + cw * dy, 4, 0, Math.PI * 2);
            c.fill();
          }
        }
    },
  },
  "tex:ceilingCenter": {
    w: 1024,
    h: 760,
    draw: (c, w, h) => {
      c.fillStyle = "#c8a458";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#22409a";
      c.fillRect(22, 22, w - 44, h - 44);
      let s = 9;
      const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      for (let i = 0; i < 26000; i++) {
        c.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},255,.05)`;
        c.fillRect(22 + r() * (w - 44), 22 + r() * (h - 44), 4, 4);
      }
      emblem(c, w / 2, h / 2, h * 0.36, "#22409a", "#f3f0e6");
      c.strokeStyle = "#f0cf73";
      c.lineWidth = 8;
      c.strokeRect(14, 14, w - 28, h - 28);
    },
  },
  "tex:frieze": {
    w: 1024,
    h: 128,
    repeat: [4, 1],
    draw: (c, w, h) => {
      c.fillStyle = "#2b5c73";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#c9a45a";
      c.fillRect(0, 0, w, 10);
      c.fillRect(0, h - 10, w, 10);
      for (let i = 0; i < 8; i++) {
        const x = (i * w) / 8;
        c.fillStyle = "#1f3f8f";
        c.fillRect(x + 10, 22, w / 8 - 20, h - 44);
        c.fillStyle = "#d8572f";
        c.beginPath();
        c.ellipse(x + w / 16, h / 2, w / 30, h / 4.5, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#f0c35a";
        c.beginPath();
        c.arc(x + w / 16, h / 2, h / 10, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = "#e9c766";
        c.lineWidth = 3;
        c.strokeRect(x + 10, 22, w / 8 - 20, h - 44);
      }
    },
  },
  "tex:dome": {
    w: 2048,
    h: 2048,
    draw: (c, w, h) => {
      c.fillStyle = "#ddd6c4";
      c.fillRect(0, 0, w, h);
      let s = 5;
      const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      const cx = w / 2,
        cy = h / 2;
      c.fillStyle = "#bf5f45";
      c.beginPath();
      c.arc(cx, cy, w * 0.4, 0, Math.PI * 2);
      c.fill();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 + Math.PI / 10,
          x = cx + Math.cos(a) * w * 0.356,
          y = cy + Math.sin(a) * w * 0.356,
          d = w * 0.036;
        c.save();
        c.translate(x, y);
        c.rotate(a + Math.PI / 2);
        c.fillStyle = "#1f1d1a";
        c.fillRect(-d, -d, 2 * d, 2 * d);
        c.fillStyle = "#9fa7a2";
        c.fillRect(-d * 0.68, -d * 0.68, d * 1.36, d * 1.36);
        c.strokeStyle = "#262420";
        c.lineWidth = d * 0.1;
        c.strokeRect(-d * 0.68, -d * 0.68, d * 1.36, d * 1.36);
        c.beginPath();
        c.moveTo(-d * 0.68, 0);
        c.lineTo(d * 0.68, 0);
        c.moveTo(0, -d * 0.68);
        c.lineTo(0, d * 0.68);
        c.stroke();
        c.strokeStyle = "#c9b98a";
        c.lineWidth = 2;
        c.strokeRect(-d * 1.08, -d * 1.08, d * 2.16, d * 2.16);
        c.restore();
      }
      emblem(c, cx, cy, w * 0.31, "#25459c", "#f2efe4");
      // Mosaic: tesserae laid in rings, grout lines drawn over the design (in place of the old speckle).
      const t = w / 256,
        rMax = w * 0.4;
      c.strokeStyle = "rgba(40,30,25,.16)";
      c.lineWidth = Math.max(1, t * 0.12);
      for (let rr = t; rr <= rMax; rr += t) {
        c.beginPath();
        c.arc(cx, cy, rr, 0, Math.PI * 2);
        c.stroke();
        const n = Math.max(6, Math.round((Math.PI * 2 * rr) / t));
        c.beginPath();
        for (let k = 0; k < n; k++) {
          const a = ((k + ((rr / t) % 2) * 0.5) / n) * Math.PI * 2;
          c.moveTo(cx + Math.cos(a) * (rr - t), cy + Math.sin(a) * (rr - t));
          c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        c.stroke();
      }
      for (let i = 0; i < 20000; i++) {
        c.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},.06)`;
        c.fillRect(Math.floor((r() * w) / t) * t, Math.floor((r() * h) / t) * t, t, t);
      }
    },
  },
  // Pit floor: white glazed tiles (白色瓷片), laid square.
  "tex:pitfloor": {
    w: 1024,
    h: 1024,
    draw: (c, w, h) => {
      c.fillStyle = "#c9c6bd";
      c.fillRect(0, 0, w, h);
      const n = 32,
        cw = w / n;
      let s = 9;
      const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const v = 236 + Math.round((r() - 0.5) * 8);
          c.fillStyle = `rgb(${v},${v - 1},${v - 5})`;
          c.fillRect(i * cw + 1.5, j * cw + 1.5, cw - 3, cw - 3);
          c.fillStyle = "rgba(255,255,255,.35)";
          c.fillRect(i * cw + 3, j * cw + 3, cw * 0.5, 2);
        }
    },
  },
  "tex:lattice": {
    w: 256,
    h: 256,
    repeat: [1, 1],
    params: { metalness: 0.55, roughness: 0.5 },
    draw: (c, w, h) => {
      c.fillStyle = "#0e0c0a";
      c.fillRect(0, 0, w, h);
      c.strokeStyle = "#2b251b";
      c.lineWidth = 9;
      for (let i = 0; i <= 4; i++) {
        c.beginPath();
        c.moveTo((i * w) / 4, 0);
        c.lineTo((i * w) / 4, h);
        c.stroke();
        c.beginPath();
        c.moveTo(0, (i * h) / 4);
        c.lineTo(w, (i * h) / 4);
        c.stroke();
      }
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j <= 4; j++) {
          const x = (i * w) / 4,
            y = (j * h) / 4;
          c.fillStyle = "#352d1f";
          for (let k = 0; k < 5; k++) {
            const a = (k * Math.PI * 2) / 5;
            c.beginPath();
            c.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 7, 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = "#4a3e2a";
          c.beginPath();
          c.arc(x, y, 5, 0, Math.PI * 2);
          c.fill();
        }
    },
  },
  "tex:hallWall": {
    w: 2048,
    h: 1024,
    repeat: [1, 1],
    draw: (c, w, h) => {
      let s = 21;
      const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      const tones = [
        [192, 174, 144],
        [186, 168, 138],
        [180, 162, 132],
        [196, 180, 152],
        [188, 170, 140],
        [184, 166, 138],
        [168, 158, 144],
        [176, 160, 130],
      ];
      c.fillStyle = "#857a66";
      c.fillRect(0, 0, w, h);
      const rows = 12;
      let y = 0;
      for (let j = 0; j < rows; j++) {
        const rh = j === rows - 1 ? h - y : (h / rows) * (0.85 + r() * 0.3),
          hh = Math.min(rh, h - y);
        let x = -r() * 200;
        while (x < w) {
          const bw = (w / 12) * (0.7 + r() * 1.0),
            t = tones[Math.floor(r() * tones.length)],
            k = 0.97 + r() * 0.06;
          const bx = Math.max(0, x),
            ex = Math.min(w, x + bw);
          c.fillStyle = `rgb(${(t[0] * k) | 0},${(t[1] * k) | 0},${(t[2] * k) | 0})`;
          c.fillRect(bx + 1.5, y + 1.5, ex - bx - 3, hh - 3);
          for (let q = 0; q < ((ex - bx) * hh) / 90; q++) {
            c.fillStyle = r() > 0.5 ? "rgba(70,55,35,.08)" : "rgba(255,245,220,.08)";
            c.fillRect(bx + r() * (ex - bx), y + r() * hh, 1.5, 1.5);
          }
          x += bw;
        }
        y += hh;
      }
    },
  },
  "tex:doorLeaf": {
    w: 512,
    h: 384,
    params: { metalness: 0.5, roughness: 0.5 },
    draw: (c, w, h) => {
      c.fillStyle = "#17150f";
      c.fillRect(0, 0, w, h);
      for (const x0 of [0, w / 2]) {
        c.strokeStyle = "#3a3224";
        c.lineWidth = 6;
        c.strokeRect(x0 + 10, 10, w / 2 - 20, h - 20);
        c.fillStyle = "#211d14";
        c.fillRect(x0 + 34, 34, w / 2 - 68, h * 0.38);
        c.fillRect(x0 + 34, h * 0.5, w / 2 - 68, h * 0.38);
        c.strokeStyle = "#4a3f2a";
        c.lineWidth = 3;
        c.strokeRect(x0 + 34, 34, w / 2 - 68, h * 0.38);
        c.strokeRect(x0 + 34, h * 0.5, w / 2 - 68, h * 0.38);
        c.fillStyle = "#6b5a38";
        for (const y of [22, h - 22])
          for (let i = 0; i < 6; i++) {
            c.beginPath();
            c.arc(x0 + 36 + (i * (w / 2 - 72)) / 5, y, 4.5, 0, Math.PI * 2);
            c.fill();
          }
      }
      c.fillStyle = "#0a0907";
      c.fillRect(w / 2 - 3, 0, 6, h);
      c.fillStyle = "#6b5a38";
      c.beginPath();
      c.arc(w / 2 - 16, h * 0.5, 9, 0, Math.PI * 2);
      c.arc(w / 2 + 16, h * 0.5, 9, 0, Math.PI * 2);
      c.fill();
    },
  },
  // Bronze door leaf: raised border, three sunk panels, studs on the top panel and a ring pull.
  "tex:tombDoor": {
    w: 360,
    h: 1380,
    params: { metalness: 0.55, roughness: 0.42 },
    draw: (c, w, h) => bronzeLeaf(c, w, h),
  },
  // Tomb doorway surround (see the hall builder): sunk panels, carved lintel panels and a key fret.
  "tex:tombPilaster": {
    w: 160,
    h: 816,
    params: { roughness: 0.25 },
    draw: (c, w, h) => {
      darkMarble(c, w, h, 41);
      sunkPanel(c, w * 0.16, w * 0.12, w * 0.68, h - w * 0.24);
    },
  },
  "tex:tombPlinth": {
    w: 256,
    h: 160,
    params: { roughness: 0.25 },
    draw: (c, w, h) => {
      darkMarble(c, w, h, 43);
      sunkPanel(c, w * 0.12, h * 0.18, w * 0.76, h * 0.64);
      cloud(c, w / 2, h / 2, h * 0.22);
    },
  },
  "tex:tombLintel": {
    w: 1328,
    h: 410,
    params: { roughness: 0.25 },
    draw: (c, w, h) => {
      darkMarble(c, w, h, 47);
      const m = h * 0.12,
        pw = w * 0.17;
      for (const x of [m, w - m - pw]) {
        sunkPanel(c, x, m, pw, h - 2 * m);
        cloud(c, x + pw / 2, h / 2, h * 0.2);
      }
    },
  },
  "tex:tombFret": {
    w: 1400,
    h: 100,
    params: { roughness: 0.3 },
    draw: (c, w, h) => {
      darkMarble(c, w, h, 53);
      c.strokeStyle = "rgba(170,160,140,.55)";
      c.lineWidth = 5;
      const u = h * 0.16,
        y0 = h * 0.18;
      c.strokeRect(3, y0 - u * 0.5, w - 6, u * 5);
      for (let x = u; x < w - 6 * u; x += 6 * u) {
        c.beginPath();
        c.moveTo(x, y0 + 4 * u);
        c.lineTo(x, y0);
        c.lineTo(x + 4 * u, y0);
        c.lineTo(x + 4 * u, y0 + 3 * u);
        c.lineTo(x + 2 * u, y0 + 3 * u);
        c.lineTo(x + 2 * u, y0 + 1.5 * u);
        c.moveTo(x, y0 + 4 * u);
        c.lineTo(x + 6 * u, y0 + 4 * u);
        c.stroke();
      }
    },
  },
  // 孫中山先生之墓 in small seal (tools/inscribe.py tombseal); the typeset column below is only the fallback.
  "tex:tombLeaf": {
    img: "tombseal",
    under: (c, w, h) => bronzeLeaf(c, w, h, false),
    w: 720,
    h: 1180,
    params: { metalness: 0.55, roughness: 0.42 },
    draw: (c, w, h) => {
      bronzeLeaf(c, w, h, false);
      const chars = [..."孫中山先生之墓"],
        size = (h * 0.62) / chars.length;
      c.font = `700 ${size * 0.9}px ${FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      chars.forEach((ch, i) => {
        const y = h * 0.2 + (i + 0.5) * size;
        c.fillStyle = "rgba(20,14,6,.7)";
        c.fillText(ch, w / 2 + size * 0.04, y + size * 0.05);
        c.fillStyle = "#c7a565";
        c.fillText(ch, w / 2, y);
      });
    },
  },
  "tex:carve": {
    w: 512,
    h: 128,
    repeat: [1, 1],
    draw: (c, w, h) => {
      c.fillStyle = "#b4a890";
      c.fillRect(0, 0, w, h);
      stoneGround(c, w, h, "#b4a890", 3);
      const ink = "rgba(60,50,35,.7)",
        hi = "rgba(255,248,230,.45)";
      const spiral = (cx: number, cy: number, R: number, dir: number) => {
        for (const [col, off] of [
          [hi, 1.6],
          [ink, 0],
        ] as [string, number][]) {
          c.strokeStyle = col;
          c.lineWidth = 3;
          c.beginPath();
          for (let i = 0; i <= 40; i++) {
            const t = i / 40,
              a = dir * t * Math.PI * 3.2,
              rr = R * (1 - t * 0.88);
            const x = cx + Math.cos(a) * rr + off,
              y = cy + Math.sin(a) * rr + off;
            i ? c.lineTo(x, y) : c.moveTo(x, y);
          }
          c.stroke();
        }
      };
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.strokeRect(6, 10, w - 12, h - 20);
      c.strokeStyle = hi;
      c.strokeRect(9, 13, w - 18, h - 26);
      for (const q of [0.25, 0.75]) {
        spiral(w * q - 26, h / 2, 22, 1);
        spiral(w * q + 26, h / 2, 22, -1);
        c.strokeStyle = ink;
        c.beginPath();
        c.moveTo(w * q - 26, h / 2 + 22);
        c.quadraticCurveTo(w * q, h / 2 + 34, w * q + 26, h / 2 + 22);
        c.stroke();
      }
    },
  },
  "tex:wallEast": {
    w: 6144,
    h: 1050,
    draw: wallInscription(ARTICLES.slice(0, 13), "國民政府建國大綱"),
  },
  "tex:wallWest": { w: 6144, h: 1050, draw: wallInscription(ARTICLES.slice(13)) },
  "tex:wallNorth": { w: 1960, h: 1050, draw: wallInscription(TESTAMENT, "總理遺囑", 12) },
  "tex:reliefFront": { w: 768, h: 312, draw: relief([0.7, 0.81, 1, 0.52, 0.78, 0.69]) },
  "tex:reliefWest": { w: 624, h: 312, draw: relief([0.74, 0.85, 0.77, 0.98, 0.82]) },
  "tex:reliefEast": { w: 624, h: 312, draw: relief([0.89, 0.74, 0.98, 0.78, 0.71, 0.82]) },
};

function bronzeLeaf(c: CanvasRenderingContext2D, w: number, h: number, studs = true) {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#6e5a36");
  g.addColorStop(1, "#4c3d24");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const b = w * 0.08;
  const bevel = (x: number, y: number, ww: number, hh: number, raised: boolean) => {
    c.lineWidth = Math.max(3, w * 0.014);
    c.strokeStyle = raised ? "rgba(255,230,170,.35)" : "rgba(0,0,0,.45)";
    c.beginPath();
    c.moveTo(x, y + hh);
    c.lineTo(x, y);
    c.lineTo(x + ww, y);
    c.stroke();
    c.strokeStyle = raised ? "rgba(0,0,0,.45)" : "rgba(255,230,170,.3)";
    c.beginPath();
    c.moveTo(x + ww, y);
    c.lineTo(x + ww, y + hh);
    c.lineTo(x, y + hh);
    c.stroke();
  };
  bevel(4, 4, w - 8, h - 8, true);
  if (studs) {
    const panels = [
      [0.04, 0.4],
      [0.43, 0.2],
      [0.66, 0.3],
    ];
    for (const [y0, hh] of panels) {
      c.fillStyle = "rgba(0,0,0,.12)";
      c.fillRect(b, h * y0, w - 2 * b, h * hh);
      bevel(b, h * y0, w - 2 * b, h * hh, false);
    }
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 9; j++) {
        const x = b * 1.8 + (i * (w - 3.6 * b)) / 3,
          y = h * 0.07 + (j * h * 0.34) / 8,
          r = w * 0.028;
        const s = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
        s.addColorStop(0, "#b99a5e");
        s.addColorStop(1, "#3a2e1a");
        c.fillStyle = s;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
    c.strokeStyle = "#a88a52";
    c.lineWidth = w * 0.025;
    c.beginPath();
    c.arc(w / 2, h * 0.53 + w * 0.12, w * 0.12, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#8a6f40";
    c.beginPath();
    c.arc(w / 2, h * 0.53, w * 0.07, 0, Math.PI * 2);
    c.fill();
  } else {
    c.fillStyle = "rgba(0,0,0,.12)";
    c.fillRect(b, b, w - 2 * b, h - 2 * b);
    bevel(b, b, w - 2 * b, h - 2 * b, false);
  }
}

/** A sunk panel: dark inner field with a light lower-right and shadowed upper-left bevel. */
function sunkPanel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const k = Math.max(3, Math.min(w, h) * 0.05);
  c.fillStyle = "rgba(0,0,0,.18)";
  c.fillRect(x, y, w, h);
  c.lineWidth = k;
  c.strokeStyle = "rgba(0,0,0,.5)";
  c.beginPath();
  c.moveTo(x, y + h);
  c.lineTo(x, y);
  c.lineTo(x + w, y);
  c.stroke();
  c.strokeStyle = "rgba(220,215,200,.22)";
  c.beginPath();
  c.moveTo(x + w, y);
  c.lineTo(x + w, y + h);
  c.lineTo(x, y + h);
  c.stroke();
}

/** A low-relief cloud scroll: a lobed roundel with two curling tails. */
function cloud(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.lineWidth = Math.max(2, r * 0.09);
  for (const [col, d] of [
    ["rgba(0,0,0,.55)", 2],
    ["rgba(190,182,160,.45)", 0],
  ] as [string, number][]) {
    c.strokeStyle = col;
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      c.moveTo(x + d + Math.cos(a) * r * 0.55 + r * 0.32, y + d + Math.sin(a) * r * 0.55);
      c.arc(
        x + d + Math.cos(a) * r * 0.55,
        y + d + Math.sin(a) * r * 0.55,
        r * 0.32,
        0,
        Math.PI * 2,
      );
    }
    c.moveTo(x + d + r * 0.25, y + d);
    c.arc(x + d, y + d, r * 0.25, 0, Math.PI * 2);
    for (const s of [-1, 1]) {
      c.moveTo(x + d + s * r * 0.9, y + d + r * 0.2);
      c.bezierCurveTo(
        x + d + s * r * 1.5,
        y + d + r * 0.1,
        x + d + s * r * 1.7,
        y + d - r * 0.5,
        x + d + s * r * 1.35,
        y + d - r * 0.55,
      );
    }
    c.stroke();
  }
}

/** Dark grey marble with faint veins. */
function darkMarble(c: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  stoneGround(c, w, h, "#2e2e30", seed);
  let s = seed * 31 + 3;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  c.lineCap = "round";
  for (let i = 0; i < w / 260; i++) {
    c.strokeStyle = `rgba(200,198,190,${0.03 + r() * 0.05})`;
    c.lineWidth = 1 + r() * 2.5;
    c.beginPath();
    let x = r() * w,
      y = -10;
    c.moveTo(x, y);
    while (y < h + 10) {
      x += (r() - 0.5) * h * 0.18;
      y += h * (0.08 + r() * 0.12);
      c.lineTo(x, y);
    }
    c.stroke();
  }
}

// Incised and gilded: a dark lip on the upper left, the gold fill offset toward the light.
function incised(c: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number) {
  c.fillStyle = "rgba(0,0,0,.6)";
  c.fillText(ch, x - size * 0.025, y - size * 0.03);
  c.fillStyle = "#c9a65e";
  c.fillText(ch, x, y);
}

// Each paragraph begins a new vertical column, read right to left. Size the grid to fit every character.
function wallInscription(lines: string[], title?: string, rows = 16): Draw {
  return (c, w, h) => {
    darkMarble(c, w, h, lines.length);
    frameLines(c, w, h, h * 0.03, "rgba(201,166,94,.35)", h * 0.004);
    const cell = (h * 0.86) / rows;
    const columns = lines.reduce((sum, line) => sum + Math.ceil([...line].length / rows), 0);
    const lead = title ? cell * 2.4 : 0;
    const pitch = Math.min(cell * 1.5, (w * 0.9 - lead) / columns);
    let x = w - (w * 0.9 - lead - pitch * columns) / 2 - w * 0.05 - pitch / 2;
    c.textAlign = "center";
    c.textBaseline = "middle";
    if (title) {
      const big = Math.min(cell * 1.35, (h * 0.84) / [...title].length);
      c.font = `700 ${big}px ${KAI}`;
      [...title].forEach((ch, i) => incised(c, ch, x, h * 0.08 + (i + 0.5) * big, big));
      x -= lead;
    }
    c.font = `700 ${cell * 0.9}px ${KAI}`;
    for (const line of lines) {
      [...line].forEach((ch, i) =>
        incised(
          c,
          ch,
          x - Math.floor(i / rows) * pitch,
          h * 0.07 + ((i % rows) + 0.5) * cell,
          cell * 0.9,
        ),
      );
      x -= Math.ceil([...line].length / rows) * pitch;
    }
  };
}

// Modelled stone relief studies. The luminance gradient supplies the raised profiles.
function relief(scales: number[]): Draw {
  return (c, w, h) => {
    c.fillStyle = "#909090";
    c.fillRect(0, 0, w, h);
    frameLines(c, w, h, h * 0.055, "#c5c5c5", h * 0.025);
    scales.forEach((scale, i) => {
      c.save();
      c.translate((w * (i + 1)) / (scales.length + 1), h * 0.88);
      c.scale(h * scale, h * scale);
      const ridge = c.createLinearGradient(-0.09, 0, 0.09, 0);
      ridge.addColorStop(0, "#969696");
      ridge.addColorStop(0.42, "#dedede");
      ridge.addColorStop(1, "#989898");
      c.fillStyle = ridge;
      c.beginPath();
      c.ellipse(0, -0.64, 0.048, 0.066, ((i % 3) - 1) * 0.14, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(-0.034, -0.59);
      c.quadraticCurveTo(-0.11, -0.55, -0.106, -0.36);
      c.lineTo(-0.064, -0.34);
      c.lineTo(-0.1, 0);
      c.quadraticCurveTo(0, 0.018, 0.089, 0);
      c.lineTo(0.055, -0.38);
      c.lineTo(0.09, -0.36);
      c.quadraticCurveTo(0.11, -0.56, 0.032, -0.59);
      c.fill();
      c.strokeStyle = "#bababa";
      c.lineWidth = 0.025;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(-0.067, -0.49);
      c.quadraticCurveTo(-0.1, -0.34, 0.028, -0.4 - (i % 3) * 0.045);
      c.stroke();
      c.beginPath();
      c.moveTo(0.01, -0.32);
      c.quadraticCurveTo(0.025, -0.2, -0.012, -0.045);
      c.stroke();
      c.restore();
    });
  };
}

export function createTextMaterials(
  renderer: THREE.WebGLRenderer,
  onRedraw: () => void,
  onImage: (loaded: number, total: number) => void = () => {},
) {
  const out: Record<string, THREE.MeshStandardMaterial> = {},
    canvases: [HTMLCanvasElement, Spec, THREE.CanvasTexture][] = [];
  for (const [name, spec] of Object.entries(specs)) {
    const cv = document.createElement("canvas");
    cv.width = spec.w;
    cv.height = spec.h;
    spec.draw(cv.getContext("2d")!, spec.w, spec.h);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (spec.repeat) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    }
    const isRelief = name.startsWith("tex:relief");
    if (isRelief) tex.colorSpace = THREE.NoColorSpace;
    out[name] = new THREE.MeshStandardMaterial({
      ...(isRelief ? { bumpMap: tex, bumpScale: 0.11, color: 0xd9d5c9 } : { map: tex }),
      roughness: 0.62,
      metalness: 0.05,
      vertexColors: true,
      ...spec.params,
    });
    canvases.push([cv, { ...spec }, tex]);
  }
  let disposed = false;
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "./";
  const total = canvases.filter(([, spec]) => spec.img).length;
  let loaded = 0;
  onImage(0, total);
  for (const [cv, spec, tex] of canvases) {
    if (!spec.img) continue;
    const im = new Image();
    // A missing inscription must not stall the loading screen; the procedural texture stays.
    im.onerror = () => onImage(++loaded, total);
    im.onload = () => {
      if (disposed) return;
      const c = cv.getContext("2d")!;
      const under = spec.under;
      spec.draw = (cc, w, h) => {
        cc.clearRect(0, 0, w, h);
        under?.(cc, w, h);
        cc.drawImage(im, 0, 0, w, h);
        spec.clean?.(cc, w, h);
      };
      spec.draw(c, cv.width, cv.height);
      tex.needsUpdate = true;
      onRedraw();
      onImage(++loaded, total);
    };
    im.src = `${base}inscriptions/${spec.img}.png`;
  }
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts?.load) {
    Promise.all([
      fonts.load(`900 64px "Noto Serif TC"`, GOLD_CHARS),
      fonts.load('500 32px "Noto Serif TC"', articles),
      fonts.load('700 32px "LXGW WenKai TC"', articles + TESTAMENT.join("")),
      fonts.ready,
    ])
      .then(() => {
        if (disposed) return;
        for (const [cv, spec, tex] of canvases) {
          const c = cv.getContext("2d")!;
          c.clearRect(0, 0, cv.width, cv.height);
          spec.draw(c, cv.width, cv.height);
          tex.needsUpdate = true;
        }
        onRedraw();
      })
      .catch(() => {});
  }
  return {
    materials: out,
    dispose() {
      disposed = true;
      canvases.forEach(([, , t]) => t.dispose());
      Object.values(out).forEach((m) => m.dispose());
    },
  };
}
