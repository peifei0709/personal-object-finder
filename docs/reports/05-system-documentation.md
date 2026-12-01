# 5. System Documentation

https://github.com/peifei0709/personal-object-finder

Fei Pei, Mustafa Khattak, Ndeye Coumba

Personal Object Finder | CS 663 Project 2 | Group 6

## Project Overview

Personal Object Finder helps blind and low-vision users find personal items. Users save a name and one to five photos, with an optional description. The app shows a box and speaks directions. This prototype has not been validated for navigation.

## System Architecture

<!-- SYSTEM_FLOW -->

| Stage | Input | Output |
| --- | --- | --- |
| SAM | Camera frame | Candidate object masks |
| Pretrained DINOv2 | Candidate crops and 1–5 reference photos | Best candidate and match score |
| Base Gemini | Scene, references, and candidate | Verified box and spoken location |
| Local tracker | Confirmed target and new frames | Moving box; loss triggers another scan |

The app confirms the target in the current frame before showing a live box. Tracking loss triggers a spoken message and another scan. Pause stops the search.

## Installation / Setup

Requirements: Android Studio/JDK, Node.js 22+, CUDA-enabled PyTorch, an Android device, and internet. Debug builds need Metro; release APKs do not. Both need the computer GPU service.

1. In repository 1, run npm install.
2. In repository 2, install model dependencies, set DINO_MODEL_VARIANT=base, and start scripts.sam_dinov2_service:app on port 8098.
3. In repository 1, run node scripts/sam-trial-proxy.mjs on port 3001. Start Metro for the mobile workspace on port 8081.
4. Reverse ports 3001 and 8081 through adb. Open apps/mobile/android in Android Studio and run app. For an independent APK, supply an HTTPS API origin at build time.

Keep the shared source in experiments/native-tracking/app/src/main/java. Download weights separately and use authorized cloud credentials.

## Data

InsDet supports matching-head training; Visual Genome supports Gemini tuning. Group photos provide references and test scenes. Part 3 lists sources and splits.

## Model A Specs

DINOv2-small compares SAM crops with all reference views using 384-dimensional pretrained features. Separately, we trained a residual matching head on InsDet with the backbone frozen. Validation selected epoch 15 and threshold 0.5851. That head is not used in the application.

## Model B Gemini Fine-Tuning Specs

Base Gemini checks the reference match and returns a box and location guidance. A separate Visual Genome experiment completed 40 tuning epochs with adapter size 2. Part 4 gives its results; the application uses Base Gemini.

## Additional Models Specs

Pretrained SAM ViT-B uses an 8-by-8 point grid. Our code filters masks, removes backgrounds, and pads crops. We did not train SAM. OpenCV tracks the confirmed target locally using multi-scale template matching.

## Mobile Application GUI + Specs

| User action | App response |
| --- | --- |
| Register an item | Save name and 1–5 photos; description optional |
| Choose an item | Select its photo from the saved list |
| Camera or upload | Return a location box and spoken guidance |
| Tracking lost | Announce loss and scan again |
| View last location | Show saved box and text; tap photo to hear again |
| Pause / Find again | Stop retries / start a fresh search |
| Delete item | Confirm before deleting its saved photos |

Read-screen and repeat controls replay speech. Passwords are never spoken.

![Updated Android camera interface](assets/camera-updated.jpg)

The screenshot shows the camera interface. It is not a scored test trial.

## Cloud / Backend Specs

Cloud Run hosts the API; Firestore stores accounts and object records. Private Cloud Storage holds references. Users manage their own items. An HTTPS tunnel supports off-site tests while the computer stays awake and online. SAM and DINOv2 remain on the computer; cloud GPU deployment is incomplete.

## Testing/Eval

| Check | Current evidence |
| --- | --- |
| API and types | 21 tests pass; TypeScript checks pass |
| Installation and model route | APK installs; pretrained DINOv2 and Base Gemini route passes API checks |
| Score reproduction | 20 saved pair scores reproduced |
| Speech and tracking | Playback confirmed; synthetic tracker test passes |
| Final camera task success | Not yet scored |
| Intended-user usability | No user study completed |

| Final camera trial record | What to measure |
| --- | --- |
| Task success | Correct item, usable box, useful guidance |
| Response time | Search pressed to first complete result |
| Error propagation | SAM miss, wrong DINOv2 selection, Gemini error, tracker loss |
| Recovery | Whether speech, retry, and saved-location replay help |
| Conditions | Clutter, similar items, occlusion, angle, distance, low light, motion, new arrangement |

Final testing will use ten new camera trials and retain failures. We will report task success, response time, and errors by component. Ten is our planned sample count.

## Results Discussions including Outcomes, Failures & Limitations

In the development experiments, pair F1 increased from 0.3343 to 0.6096, and Gemini detailed guidance increased from 22.6% to 32.3%. Spatial-relation accuracy decreased. These scores are separate from application task success. Wrong boxes, network delay, computer dependence, and limited user testing remain problems. Changes in box size give only approximate closer/farther cues.

## Instructions for Reproducing the System

Repository 1: https://github.com/peifei0709/personal-object-finder

Repository 2: https://github.com/peifei0709/personal-object-finder-models

Follow setup, register an item, and test camera/upload, speech, tracking recovery, replay, and deletion. Repository 2 contains training and evaluation commands.

Clean-download execution screenshots and final camera scores are still needed.

## Demonstration Video

https://youtu.be/YfsLhrviLwQ
