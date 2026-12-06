# Device pictures

iPhone 18 Pro renders used on the Start here, Case study and Architecture pages.

How they are made:

1. `node scripts/capture-hub-screens.mjs` (Storybook running on port 6007) captures each screen from its story at 1206 × 2622 px into `src/docs/hub/screens/`.
2. Each capture is rendered with ls.graphics on **iPhone 18 Pro Isolated, Scene 7** (mockup id `6b0734cec3f5e537fef5f6ff`, black), transparent background, trimmed, 2000 px long edge.
3. The PNG is converted with `cwebp -q 88 -alpha_q 95 -resize 760 0`.

Every picture is a real story in this Storybook. The story id for each file is in `SCREENS` in the capture script.
