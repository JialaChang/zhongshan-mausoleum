import { HeritageBuilder } from "./builder";
import { landscape, siteWorks, mudao, LM, zOf } from "./site";
import { T } from "./timeline";
import { hall, tomb, gate, pavilion, pailou } from "./buildings";
import { city } from "./city";
import { park } from "./park";
import { houses } from "./houses";

export { LM, zOf };
/** The third contract's buildings are built in sequence with the camera following, so each schedule is shortened to fit. */
const K3 = 0.55;

/** Build steps, so a caller can yield to the browser between them and report real progress. */
/** BUILD_STEPS from this one on build the mausoleum itself, which the walker collides with; the ones before
 * are its setting. */
export const FIRST_SOLID = 4;
export const BUILD_STEPS: ((b: HeritageBuilder) => void)[] = [
  landscape,
  city,
  park,
  houses,
  siteWorks,
  hall,
  tomb,
  (b) => b.scaled(T.gate, K3, gate),
  (b) => b.scaled(T.pavilion, K3, pavilion),
  (b) => b.scaled(T.boai, K3, pailou),
  mudao,
];
