# Home, coaching and partners pages (`/`, `/coaching`, `/partners` and their French versions)

The redesigned home page, taken from `t3/main-page-visual-review` and kept apart from the rest of the site.

- It has its own root layouts, `src/app/(home-en)` and `src/app/(home-fr)`, so its styles never reach other pages.
- Files here mirror `src/components`, `src/data` and `src/styles` on that branch, with `@/` written as `@/home/`.
- Different from that branch on purpose: copy names only timing-room features that are live here, the FIS guide
  links are left out (that page is not on `main`), and legal links and structured data come from `src/data`.
- When the rest of that branch goes live, take its files whole and delete this folder and the two `(home-*)` groups.

## Coaching page

- Built here, not on that branch: `components/coaching`, `data/coachingData.ts` and `styles/coaching.css`. It reuses
  the home header, footer and `course.css`. When the redesign branch goes live, keep these files over its `ShopView`.
- Coaching is not for sale yet. Each visitor can set one gate per course, and a course opens once it has all its gates.
  Goals are in `COURSE_GOALS`; counts come from `/api/hub/interest`, which stores totals only, so nobody can be
  contacted unless they write. To open a course, change its copy in `COACHING_COPY`.

## Partners page

- Also built here: `components/partners`, `data/partnersData.ts` and `styles/partners.css`. Keep these files over the
  redesign branch's `PartnersView`.
- The brand typed in the hero only changes the picture and the subject of the mail links. It is never stored or sent.
- `clothPrint.ts` holds the outline of the cloth in `run-gate.webp`. If that picture changes, measure it again.
- `data/supporters.ts` is the list of official supporters. **One entry is one gate in the run**: copy an entry, change
  the name and two colours, and the loop, the names under it and the pole colours follow. A one-colour SVG logo in
  `public/media/supporters` is optional: the cloth tints it, the list under the scene shows its own `fill`. The scene
  never changes, only the gates do.
- They are supporters (gear, help through the club), not sponsors. Keep that word off the page.
- `components/partners/run` draws the run. `course.ts` picks one thing, where the racer goes, and works out the rest
  from it: the line, the bend, the gates, the tracks and the spray. Change the turn there and nowhere else. Its numbers
  are measured in the footage (64 km/h, gates 24 m apart, 40 degrees across the hill as the edges change, 12 m radius
  at the gate); only the slope, 16 degrees, is an estimate. `camera.ts` is a second skier behind the racer, on a line
  that rounds every pole on the outside, as low as the lens of the film was; where it stands also decides where the
  skis point on the hill, so do not move it by eye. `world.ts` lays out the hill, the forest, the nets, the lift and the skis; `gateArt.ts` prints the cloths;
  `engine.ts` and `shaders.ts` draw; `stage.ts` plays the clip; `SupportersRun.tsx` loads all of it near the screen.
- `turn.mp4` and `turn-s.mp4` are the racer alone, from the home page's own footage: colour in the top half, matte in
  the bottom half, 144 frames for one turn, starting `CLIP_LEAD` before the edges change. Odd turns show it mirrored.
- The skis are drawn, not filmed. `SKI` in `pose.ts` has a place, a direction, a climb and an edge angle for **each ski
  on its own**, every eight frames, fitted to the 4K film; the two are never quite parallel. A new clip needs a new
  table. Measured: tips, tails, upper edges and the red heel pieces wherever the film shows them; the drawn ski lands
  within 3 to 8 pixels of them on average (520 pixels are a metre), 14 at worst. Estimated: what spray, gates or the
  other boot hide, carried over from the frames around it and from the same ski in the next turn (both skis at frames
  152-195, the left tail at 0-56 and 112-223, the left tip after 224, the right tip at 150-250, the right tail at
  88-240 and after 268), and frames 194-226, where the clip blends two ends of the film. The lower edge sits in the
  snow (`SOLID_FS` covers it, more the further it tips), so the edge angle leans on the shin and the boot. The bend follows from the edge angle and the line.
- The hill's small rolls (`rolls` in `world.ts`, and the same sum in `shaders.ts`) repeat how the skis tip against the
  film's camera through the turn. Its side slope could not be told apart from the camera's own tilt: it stays flat.
- `skis.webp` holds both topsheets, left and right, tip up, made from Rossignol's product photo of the 193 cm GS ski.
- `alps*.webp` is the view down the valley. Its relief comes from swisstopo's elevation data: **the credit under the
  run has to stay**. `trees*.webp` (trees and rocks), `snow-*.webp` and `lift.bin` (pylon and chair) are our own
  renders, partly from CC0 models by Poly Haven. All share one sun, set at the top of `shaders.ts`.
- `run-still*.webp` stand in without WebGL, without JavaScript or on data saver, and show the first supporters at
  the moment the run opens (`OPEN_AT` in `stage.ts`); make new ones when the list changes a lot.
- The printed page is the press kit alone. The biography and the facts live in `partnersData.ts`; check them after
  each season against `careerData.ts`.
