# 5. System Documentation

Personal Object Finder | CS 663 Project 2 | Group 6

## Project Overview

We help blind and low-vision users find their own items. Users register a name and one to five photos; description is optional. The app gives a location box and spoken directions. This course prototype has not been validated for navigation.

## System Architecture

<!-- SYSTEM_FLOW -->

| Stage | Input | Output |
| --- | --- | --- |
| SAM | Camera frame | Candidate object masks |
| Pretrained DINOv2 | Candidate crops and 1–5 reference photos | Best candidate and match score |
| Base Gemini | Scene, references, and candidate | Verified box and spoken location |
| Local tracker | Confirmed target and new frames | Moving box; loss triggers another scan |

The app reacquires the target before displaying a live box. On loss, it speaks, hides the box, and retries. Pause stops retries.

## Installation / Setup

Requirements: Android Studio/JDK, Node.js 22+, Python with CUDA-enabled PyTorch, an Android device, and internet access. Debug builds need Metro. Independent release APKs include JavaScript and need no Metro; the computer GPU service is still required.

1. In repository 1, run npm install.
2. In repository 2, install model dependencies, set DINO_MODEL_VARIANT=base, and start scripts.sam_dinov2_service:app on port 8098.
3. In repository 1, run node scripts/sam-trial-proxy.mjs on port 3001. Start Metro for the mobile workspace on port 8081.
4. Reverse ports 3001 and 8081 through adb. Open apps/mobile/android in Android Studio and run app. For an independent APK, supply an HTTPS API origin at build time.

Keep experiments/native-tracking/app/src/main/java: the main Android build uses this source. Restore weights/data separately and use authorized cloud credentials.

## Data

Part 3 documents all sources and splits. InsDet trains the matching head; Visual Genome trains detailed Gemini v2. Group phone photos support registration and scene tests.

## Model A Specs

DINOv2-small provides 384-dimensional features and compares SAM crops with all reference views. The current yellow app uses pretrained features. Separately, an InsDet experiment trains a residual matching head with the backbone frozen; epoch 15 and threshold 0.5851 were selected on validation. That head is not used by the current app.

## Model B Gemini Fine-Tuning Specs

The current app uses Base Gemini for reference verification, a final box, and location guidance. Separately, detailed-guidance v2 completed 40 tuning epochs with adapter size 2 using Visual Genome. Its metrics are development results, not evidence of fine-tuned Gemini integration in the current app.

## Additional Models Specs

Pretrained SAM ViT-B proposes masks using an 8-by-8 point grid. Tiny and oversized candidates are excluded. SAM is not student-trained. OpenCV follows the final target locally using multi-scale template matching; it is tracking logic rather than another trained network.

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

This screenshot documents the shared camera UI, not a scored trial. The current app has a yellow/orange icon and uses pretrained DINOv2 and Base Gemini. The trained app build is no longer part of the current submission.

## Cloud / Backend Specs

Cloud Run hosts the API, Firestore stores account/object metadata, and private Cloud Storage holds references. Access and deletion are restricted to the owner. An HTTPS tunnel supports off-site testing with the computer GPU. The computer must stay awake and online. Cloud GPU deployment was rejected for missing quota and is not complete.

## Testing/Eval

| Check | Current evidence |
| --- | --- |
| API and types | 21 tests pass; TypeScript checks pass |
| Installation and model route | Yellow APK installs; pretrained/Base route passes API smoke checks |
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

Plan ten new camera trials, retain failures, and report success counts, response time, and failures by component. Ten is our proposed sample count.

## Results Discussions including Outcomes, Failures & Limitations

Development pair F1 rises from 0.3343 to 0.6096; Gemini detailed guidance rises from 22.6% to 32.3%, but relation accuracy falls. These experiments do not meet the current app's fine-tuned-model integration criteria. Wrong boxes, approximate distance cues, network delay, computer dependence, and limited user testing remain problems.

## Instructions for Reproducing the System

Repository 1: https://github.com/peifei0709/personal-object-finder

Repository 2: https://github.com/peifei0709/personal-object-finder-models

Repository 2 contains the training, tuning, and comparison commands. Follow setup above; test registration, camera/upload, retry, speech, replay, and deletion.

Still needed: pushed source, clean-download execution screenshots, and final camera scores.

## Demonstration Video

YouTube URL pending. Narrate the actual camera workflow, unseen arrangements, success, and failure/recovery. Show measured performance and limits. Exclude code and notebooks. Presentation: eight minutes plus Q&A.
