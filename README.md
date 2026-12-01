# Personal Object Finder

An Android app for blind and low-vision users to find a registered personal item. Save one to five reference photos, select the item by photo, then use the camera or upload a scene. The app shows a box and speaks location guidance.

## Current yellow-icon app

| Component | Role |
| --- | --- |
| Pretrained SAM ViT-B | Propose candidate object masks |
| Pretrained DINOv2-small | Match candidate crops with saved reference photos |
| Base Gemini | Verify the item and give a location box and guidance |
| On-device OpenCV tracker | Follow the confirmed target; announce loss and rescan |

The current app uses pretrained models. The matching-head and Gemini tuning experiments remain in [repository 2](https://github.com/peifei0709/personal-object-finder-models); their results do not describe the model weights used by this app.

```mermaid
flowchart LR
  C[Camera or uploaded scene] --> P[Orientation and resizing]
  P --> S[SAM masks]
  S --> X[Masked square crops]
  R[1–5 saved reference photos] --> D[DINOv2 matching]
  X --> D
  D --> G[Base Gemini]
  R --> G
  C --> G
  G --> U[Verified box and spoken guidance]
  U --> T[On-device tracking]
  T -->|Lost: announce and rescan| C
```

## Submission links

[Combined Documentation Report PDF for Canvas](output/pdf/current/Project2_Documentation_Report.pdf)

| Item | Location |
| --- | --- |
| 1. Mobile source | This repository |
| 2. Model development | [Repository 2](https://github.com/peifei0709/personal-object-finder-models) |
| 3. Data Documentation | [PDF](output/pdf/current/03_Data_Documentation.pdf) |
| 4. Model Results | [PDF](output/pdf/current/04_Model_Results.pdf) |
| 5. System Documentation | [PDF](output/pdf/current/05_System_Documentation.pdf) |

Development uses InsDet for matching-head experiments and Visual Genome for Gemini tuning. Group phone photos provide registration references and diagnostic scenes. These are the three documented data sources. See [data report](docs/reports/03-data-documentation.md).

## Local setup

Requirements: Node.js 22+, Android Studio/JDK, Android SDK, an Android device, internet, and a CUDA-capable computer.

1. Run `npm install`.
2. In repository 2, install dependencies, set `DINO_MODEL_VARIANT=base`, and run `scripts.sam_dinov2_service:app` on port 8098.
3. Here, run `node scripts/sam-trial-proxy.mjs`. The yellow app proxy listens on port 3001 and explicitly requests Base Gemini.
4. Run `npm run start --workspace @object-finder/mobile` for Metro.
5. Reverse ports 3001 and 8081 with adb. Open `apps/mobile/android` in Android Studio and run the app.

Keep `experiments/native-tracking/app/src/main/java`: the Android app shares this native camera/tracker source. Public model weights download at first start; the yellow app does not require the trained matching-head checkpoint.

## Independent APK and remote testing

From `apps/mobile/android`, use the Android Studio JDK as JAVA_HOME:

```powershell
./gradlew.bat app:assembleRelease -PreactNativeArchitectures=arm64-v8a -PobjectFinderApiUrl=https://YOUR-HTTPS-HOST
```

The HTTPS origin must forward to the computer API on port 3001. This builds the yellow package `edu.cs663.objectfinder.baseline`. JavaScript is bundled, so Metro and adb are not needed after installation. The course APK uses the development signing key.

| Location | Runs there |
| --- | --- |
| Tablet | Camera, UI, speech, tracking |
| Computer GPU | SAM and DINOv2 |
| Google Cloud | Base Gemini, accounts, object metadata, private references |
| HTTPS tunnel | Off-site connection to the computer |

The computer must stay awake and online. Cloud GPU deployment is not complete. Temporary tunnel addresses change when restarted. See [remote testing](docs/remote-testing.md).

## Checks and remaining work

```powershell
npm test --workspace @object-finder/api
npm run typecheck --workspaces --if-present
```

The API has 21 passing tests. The yellow remote route was checked and its independent APK installed on the tablet. New camera-trial scoring, end-to-end response times, execution screenshots, and a narrated video remain.

The current app does not integrate the fine-tuned head or fine-tuned Gemini. The teacher's fine-tuned-model integration criteria are therefore not met by this runtime.

[Code guide](docs/code-guide.md) · [Delivery checklist](docs/current-delivery-check.md)

