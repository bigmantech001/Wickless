import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

export const sans = loadInter("normal", { weights: ["400", "500", "600", "800"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["400", "500", "700"], subsets: ["latin"] }).fontFamily;

/** The app's own palette: the film is set inside the product's chart, not on a stage beside it. */
export const C = {
  canvas: "#070a11",
  surface: "#03050a",
  raised: "#0d121c",
  line: "#161b26",
  lineStrong: "#252c3a",
  fg: "#eef0f4",
  fg2: "#8b94a7",
  fg3: "#586276",
  band: "#ffb224",
  bandDim: "#5c4310",
  up: "#25d695",
  down: "#ff5a5f",
};
