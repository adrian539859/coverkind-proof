# CoverKind Proof

![CoverKind Proof — More proof. Less cover-up.](./docs/media/coverkind-cover.jpg)

**A makeup fitting room with receipts.**

CoverKind Proof uses YouCam Skin Analysis and Makeup VTO to help someone choose what matters, compare four controlled coverage looks, and start with the lightest convincing option.

**[Try the live experience](https://coverkind-proof.adrianc.pro)** · **[Watch the 76-second demo](https://youtu.be/Vnyk6hf5Wfc)**

## The experience

### One face. Four controlled looks.

![Bare, Veil, Balance, and Full coverage shown on the same face](./docs/media/four-controlled-looks.jpg)

### See the focus. Then choose less.

![A YouCam Skin Analysis concern map leading to Veil as the lightest match](./docs/media/focus-to-lightest-match.jpg)

### Drag the line. Trust your eyes.

![The Change Lens comparing Bare and Veil side by side](./docs/media/change-lens.jpg)

### Your face. Your proof.

![The live CoverKind portrait-upload experience](./docs/media/try-it-live.jpg)

## Why it stands out

| Familiar beauty-tech pattern | CoverKind’s move |
| --- | --- |
| Maximize the transformation | Recommend the lowest qualifying coverage |
| Hide beautification controls | Show a Zero-Smooth Lock with both values fixed at `0` |
| Show a single “after” | Compare Control, Veil, Balance, and Full |
| Treat AI output as a verdict | Let the user choose the concern and decision boundary |
| Make broad efficacy claims | Report declared image-change heuristics and limitations |
| Keep the pipeline invisible | Produce an inspectable Decision Receipt |

## Judge demo

1. Start with Mina, a clearly labeled synthetic subject.
2. Select redness, blemishes, spots, or dark circles from real Skin Analysis outputs.
3. Move through four real Makeup VTO renders while shade, finish, and smoothing stay fixed.
4. Drag the Change Lens to compare the zero-makeup control with the selected render.
5. Toggle the API concern mask and change map.
6. Inspect the CIE76 visual-change ledger and Zero-Smooth Lock.
7. See CoverKind select the first preset that clears both declared boundaries.
8. Copy the resulting Decision Receipt—or run the same flow on a live portrait.

## Stack

- Next.js 16 App Router, React 19, and TypeScript
- CSS Modules with responsive and reduced-motion treatments
- YouCam Skin Analysis v2.1
- YouCam Makeup VTO v2.0
- CIE76/Delta E visual-audit engine
- Sharp for deterministic prepared-demo assets
- Vitest for audit-engine tests

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Create `.env` from `.env.example` and set the server-only credential:

```dotenv
YOUCAM_API_KEY=your_key_here
```

Never prefix the key with `NEXT_PUBLIC_`; the browser only calls CoverKind’s server routes.

## Commands

```bash
npm run typecheck
npm test
npm run build
npm run cf:build
npm run cf:typegen
npm run deploy
node scripts/prepare-demo.mjs
node scripts/prepare-demo.mjs --overlays-only
```

`prepare-demo.mjs` performs one Skin Analysis task and four Makeup VTO tasks, then persists the returned assets under `public/demo`. The prepared run consumed 13 API units. `--overlays-only` rebuilds local visual layers without consuming more units.

## API surface

| Route | Input | Output |
| --- | --- | --- |
| `POST /api/analyze` | Multipart `image` plus optional `concerns` | Scores and persisted raw mask data URLs |
| `POST /api/render` | Multipart `image`, `preset`, optional `shade` and `product` | Rendered image bytes plus audit headers |

The browser converts live portraits to metadata-free JPEGs with a 1600 px maximum edge. Both routes then validate contents and dimensions, keep credentials server-side, disable caching, reject cross-site browser posts, apply Cloudflare’s distributed rate limit, and translate upstream errors into a narrow public error shape.

## Cloudflare deployment

The Next.js app is deployed as the `coverkind-proof` Worker with the custom domain [coverkind-proof.adrianc.pro](https://coverkind-proof.adrianc.pro). `npm run cf:build` temporarily excludes local `.env` files from OpenNext’s production bundle and fails if any local credential value is detected in `.open-next`.

The production Worker requires `YOUCAM_API_KEY` as an encrypted Cloudflare secret. Once that secret exists, deploy updates with:

```bash
npm run deploy
```

## Prepared proof

The default demo uses an original synthetic portrait generated for this project. YouCam produced the four makeup states and four concern masks from that portrait. The UI labels the subject and never presents her as a real person.

| Controlled state | Coverage input | Smoothing strength | Smoothing color |
| --- | ---: | ---: | ---: |
| Control | 0 | 0 | 0 |
| Veil | 30 | 0 | 0 |
| Balance | 65 | 0 | 0 |
| Full | 100 | 0 | 0 |

## Truth boundaries

- Concern masks audit a render; Makeup VTO does not accept them as placement instructions.
- The ledger measures image differences, not concealment efficacy, treatment, attractiveness, or real-world wear.
- Zeroing exposed smoothing controls does not claim that the rendering engine performs no other processing.
- Signed provider URLs are downloaded server-side or persisted in the prepared demo before expiry.
- Live uploads are used for the active request and are not written to project storage by the routes.

## Project map

```text
src/app/                 landing page and server routes
src/components/          studio, Change Lens, live proof, brand UI
src/data/demo.ts         prepared subject, concerns, thresholds, receipts
src/lib/audit.ts         CIE76 metrics and least-enough recommendation
src/lib/youcam.ts        validated YouCam client and task orchestration
public/demo/             persisted real API demo outputs
scripts/prepare-demo.mjs reproducible prepared-demo pipeline
```

CoverKind’s memorable sentence: **It doesn’t ask how much makeup it can add. It shows how little may be enough.**

## License

The project source is available under the [MIT License](./LICENSE). YouCam API
outputs and other provider-derived assets remain subject to their applicable
provider terms.
