# 5. System Documentation

https://github.com/peifei0709/personal-object-finder

Fei Pei, Mustafa Khattak, Ndeye Coumba

Personal Object Finder | CS 663 Project 2 | Group 6

## Project Overview

Personal Object Finder helps blind and low-vision users find personal items. Users save a name and one to five photos, with an optional description. The app shows a box and speaks directions. This prototype has not been validated for navigation.

The goal is to find a particular item among similar objects, such as one bottle among several bathroom products. Users choose its saved photo without remembering its name. Spoken guidance describes the surface and nearby landmarks, adding useful location information to the object label.

This report describes the fine-tuned configuration evaluated during development: a trained DINOv2 matching head and fine-tuned Gemini. The installed baseline configuration is separate; its results must not be reported as fine-tuned-model results.

## System Architecture

<!-- SYSTEM_FLOW -->

| Stage | Input | Output |
| --- | --- | --- |
| SAM | Camera frame | Candidate object masks |
| DINOv2 + trained matching head | Candidate crops and 1–5 reference photos | Best candidate and match score |
| Fine-tuned Gemini v2 | Scene, references, and candidate | Verified box and spoken location |
| Local tracker | Confirmed target and new frames | Moving box; loss triggers another scan |

The app confirms the target in the current frame before showing a live box. Tracking loss triggers a spoken message and another scan. Pause stops the search.

The scene and reference photos serve different purposes. SAM searches the scene for possible object regions. DINOv2 compares those regions with all saved views of the selected item. Gemini receives the scene, references, and selected candidate to check the match and provide location guidance. A final box is displayed only after verification and coordinate checks.

Preprocessing corrects orientation, converts images to RGB, and resizes scenes to a maximum long edge of 768 pixels. SAM masks become white-background square crops. Box coordinates are scaled back to the original image for display.

## Installation / Setup

Requirements: Android Studio/JDK, Node.js 22+, CUDA-enabled PyTorch, an Android device, and internet. Debug builds need Metro; release APKs do not. Both need the computer GPU service.

1. In repository 1, run npm install.
2. In repository 2, install dependencies, restore results/dinov2_insdet_head_v1/best.pt, set DINO_MODEL_VARIANT=tuned, and start scripts.sam_dinov2_service:app on port 8099.
3. In repository 1, run node scripts/sam-trial-proxy.mjs --tuned on port 3000. The proxy explicitly requests fine-tuned Gemini. Start Metro on port 8081 for debug builds.
4. Point the test build at the fine-tuned proxy, using an HTTPS API origin for remote access. For local debug testing, reverse ports 3000 and 8081 through adb. The installed baseline APK is not changed by these setup steps.

Keep the shared source in experiments/native-tracking/app/src/main/java. Download weights separately and use authorized cloud credentials.

For testing away from the computer, build an independent APK with the HTTPS origin supplied through objectFinderApiUrl. The tunnel forwards requests to the computer API. Leave the vision service, proxy, and tunnel running, and keep the computer awake and connected. A temporary tunnel gets a new address when restarted, so the installed APK then needs an updated endpoint.

## Data

InsDet supports matching-head training; Visual Genome supports Gemini tuning. Group photos provide references and test scenes. Part 3 lists sources and splits.

Registration views show the same physical object from different angles. Scene photos contain the item in its surroundings, including clutter and partial occlusion. The downloaded group collection has 39 reference photos and 36 scenes. These scenes were inspected during development, so they are diagnostic examples rather than a new unseen final test set.

## Model A Specs

DINOv2-small produces 384-dimensional features for each candidate crop and reference view. We trained a residual matching head on InsDet for 15 epochs while keeping the DINOv2 backbone frozen. This is matching-head training, not full-backbone fine-tuning. Validation selected epoch 15 and threshold 0.5851.

The fine-tuned configuration loads that head before matching. Each crop is compared with all registered views, and the strongest view score selects the candidate. InsDet provides 12,000 training pairs, 1,000 validation pairs, and 4,000 test pairs. Group phone scenes were excluded from head training. Part 4 compares the head with pretrained DINOv2 on the same test pairs.

## Model B Gemini Fine-Tuning Specs

Fine-tuned Gemini detailed-guidance v2 checks the selected candidate against the registered views and returns a final box and location guidance. It was tuned on 100 Visual Genome examples, with 22 validation examples. The completed job used 40 epochs and adapter size 2. Its endpoint ends in 5520040952644763648.

Guidance names the supporting surface or container, followed by nearby landmarks when visible. The backend checks box coordinates before display. The base-versus-tuned comparison uses the same 31 held-out marked images and appears at the end of Part 4. Those scores measure guidance after target marking, not complete camera-search accuracy.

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

Registration photos stay under the signed-in account. Search progress and outcomes have spoken feedback. After tracking loss, the saved-location view keeps the last confirmed photo, box, and directions; tapping it repeats the guidance. This saved image does not update when the object moves.

![Updated Android camera interface](assets/camera-updated.jpg)

The screenshot shows the camera interface. It is not a scored test trial.

## Cloud / Backend Specs

Cloud Run hosts the API; Firestore stores accounts and object records. Private Cloud Storage holds references. Users manage their own items. An HTTPS tunnel supports off-site tests while the computer stays awake and online. SAM and DINOv2 remain on the computer; cloud GPU deployment is incomplete.

## Testing/Eval

| Check | Current evidence |
| --- | --- |
| API and types | 21 tests pass; TypeScript checks pass |
| Fine-tuned route | Recorded API check confirms the trained DINOv2 head and fine-tuned Gemini |
| Installed baseline | APK launch checked separately; not fine-tuned-route evidence |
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

For each trial, record the selected item, conditions, output screenshot, and whether the final box and guidance identify the correct item. Measure time from pressing Search until the first complete result. Include image capture, upload, model processing, and guidance in that measurement. A backend request time alone is not the user's total wait.

Review failures by stage: SAM proposal, DINOv2 selection, Gemini box and description, then tracking. Mark unknown causes explicitly. Record the app's response and whether retry or saved-location replay helps the user continue.

## Results Discussions including Outcomes, Failures & Limitations

In the development experiments, pair F1 increased from 0.3343 to 0.6096, and Gemini detailed guidance increased from 22.6% to 32.3%. Spatial-relation accuracy decreased. These scores are separate from application task success. Wrong boxes, network delay, computer dependence, and limited user testing remain problems. Changes in box size give only approximate closer/farther cues.

A missing SAM proposal prevents correct candidate selection. Gemini may correct a wrong candidate or accept the error. Coordinate validation rejects invalid boxes but cannot establish object identity. Part 4 includes successful and failed examples from these stages.

## Instructions for Reproducing the System

Repository 1: https://github.com/peifei0709/personal-object-finder

Repository 2: https://github.com/peifei0709/personal-object-finder-models

Follow setup, register an item, and test camera/upload, speech, tracking recovery, replay, and deletion. Repository 2 contains training and evaluation commands.

Clean-download execution screenshots and final camera scores are still needed.

## Demonstration Video

https://youtu.be/YfsLhrviLwQ
