# CS 663 delivery checklist

Status values: `Not started`, `In progress`, `Implemented`, `Tested`, `Documented`, `Delivered`.

## Repository 1 - mobile application and integrated system

| Requirement | Status | Evidence / next action |
| --- | --- | --- |
| Functional Android application | Tested | Android emulator build and launch verified; final real-phone test remains |
| Real camera acquisition | Implemented | Registration and search-frame capture implemented; real-phone testing remains |
| User task control and processing state | Implemented | Search/register controls and processing indicator |
| Result and graceful recovery UI | Tested | Ambiguity, not-found, uncertain match, guidance failure states, and one-call Gemini fallback after three failed frames |
| Registered-object retrieval and ambiguity resolution | Implemented | Weighted text retrieval; semantic embedding evaluation remains |
| Persistent registered-object storage | Tested | Account-scoped Firestore records and private Cloud Storage photos |
| Grounding DINO integration | Implemented | Cloud Run service works; candidate-recall evaluation remains |
| Fine-tuned Model A integration | Implemented | Siamese MobileNetV3 selects Grounding DINO candidates |
| Fine-tuned Gemini integration | Implemented | Confirmed target frame is sent for tuned spatial guidance |
| Temporal/frame acquisition strategy | Tested | Periodic frames with two-of-three confirmation; Gemini fallback is limited to one call after three unsuccessful frames |
| Spoken accessible guidance | Implemented | Gemini guidance is displayed and spoken with Android TTS |
| Installation and reproduction documentation | Documented | README and report draft include local and Android setup; clean-machine check remains |

## Repository 2 - model development

| Requirement | Status | Evidence / next action |
| --- | --- | --- |
| Separate model repository | Implemented | [`personal-object-finder-models`](https://github.com/peifei0709/personal-object-finder-models) contains the public-data pipeline and pretrained baseline |
| Model A training/fine-tuning | Tested | Staged fine-tuning pilot complete; final phone-condition evaluation remains |
| Pretrained Model A baseline | Tested | Six-instance Washington RGB-D pilot: 0.7653 test accuracy and 0.7282 F1 on 3,000 held-out pairs; results in the model repository |
| Gemini fine-tuning | Tested | Vertex AI tuned endpoint and held-out evaluation results recorded |
| Base Gemini comparison | Tested | Base and tuned Gemini evaluated on the same guidance-v2 split |
| Data preparation and split scripts | Implemented | Washington RGB-D downloader, session manifest, positive pairs, and same-category hard negatives |
| Quantitative model evaluation | In progress | Model metrics exist; real-camera success/failure analysis remains |

## Documentation report PDF

| Requirement | Status |
| --- | --- |
| Project overview and intended users | Documented |
| Final architecture diagram and component data flow | Documented |
| Data source, collection, annotations, splits, limitations and bias | Documented |
| Model A specifications and comparison | Documented |
| Fine-tuned Gemini specifications and comparison | Documented |
| Additional model specifications | Documented |
| Mobile GUI and accessibility specifications | Documented; screenshots remain |
| Cloud/backend specifications | Documented |
| Full-system testing and error propagation | Not started |
| Outcomes, failures and limitations | In progress; model failures documented, camera trials remain |
| Reproduction instructions | Documented; clean-machine check remains |
| Report link from Repository 1 README | Implemented |

## Remaining final delivery items

- Narrated YouTube demonstration using the actual mobile camera and previously unseen examples.
- Final presentation: problem, users, architecture, models, data, training, application, evaluation, results, failures, and lessons.
- Real-camera trials, response-time measurements, and failure counts by model stage.
- GitHub Issues, project tasks, meaningful weekly commits, and identifiable contributions from every member.

## Canvas Project 2 Results rubric

Use these exact section numbers in the Android repository documentation.

### Section 1 - App execution instructions (5 points)

- [ ] **1.1** Canvas submission folder showing every uploaded file.
- [ ] **1.2** A clean `temp` directory after downloading and unzipping the Canvas submission; show the directory structure.
- [ ] **1.3** Android Studio with the project opened from that `temp` directory.
- [ ] **1.4** The application running from the downloaded copy. If Run is not enough, include each additional setup step and screenshot.
- [ ] Add short download, unzip, Android Studio, backend/API, and Run instructions beside the screenshots.

These screenshots must be captured from the final Canvas upload, so they cannot be completed before the final zip is submitted.

### Section 2 - Code description (5 points)

- [x] List every submitted source/configuration file and give one plain-language sentence describing its purpose and current state.
- [x] Separate generated Android files and dependencies from code written by the group.
- [x] Draft is in [`docs/project2-results.md`](docs/project2-results.md).

### Section 3 - Testing (20 points)

**GitHub A - models**

- [x] Training and validation accuracy/loss data are generated.
- [x] Model metrics and Gemini base-versus-tuned results are saved in the model repository.
- [ ] Publish the final selected checkpoint's curve. A staged fine-tuning curve is linked now, but the selected checkpoint did not save its epoch history.
- [x] Show **10 unique held-out test images** with the input image, expected target, predicted box/result, and pass/fail outcome.

**GitHub B - Android app**

- [ ] **3.1a** App icon and initial GUI during startup.
- [ ] **3.2+** Screenshots for login, object selection, multi-view registration, camera search, successful result with box, uncertain/not-found recovery, and spoken location guidance.
- [x] API automated tests pass (16/16) and Android/API TypeScript checks pass.

### Section 4 - Completion comments (5 points)

- [x] Compare the final system with the proposal.
- [x] State what works, what is incomplete, known errors, and the likely cause of each error.
- [x] Include current limitations: similar containers, loose Grounding DINO boxes, rotation/occlusion misses, Cloud Run cold starts, and Gemini fallback latency/cost.

### Section 5 - Live YouTube demonstration (5 points)

- [ ] Record a live end-to-end run on the Android device.
- [ ] Show registration, selection, camera search, a successful result, and at least one recovery/failure case.
- [ ] Say the measured success rate aloud (for example, `8/10 trials`) and briefly describe the failures. A demo without accuracy discussion loses rubric credit.

### Application (160 points)

- [x] Registration, login, persistent account data, object selection, camera scanning, three-model processing, red-box output, Gemini guidance, and speech are implemented.
- [x] One-call Base Gemini fallback is deployed after three unsuccessful local-model frames.
- [x] Deployed fallback test on `IMG_9886`: matched the tilted Nivea bottle with confidence `0.95`.
- [ ] Run and record the final 10-trial Android-device test before claiming the application is complete.

