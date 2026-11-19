# CS 663 delivery checklist

Status values: `Not started`, `In progress`, `Implemented`, `Tested`, `Documented`, `Delivered`.

## Repository 1 - mobile application and integrated system

| Requirement | Status | Evidence / next action |
| --- | --- | --- |
| Functional Android application | Tested | Android emulator build and launch verified; final real-phone test remains |
| Real camera acquisition | Implemented | Registration and search-frame capture implemented; real-phone testing remains |
| User task control and processing state | Implemented | Search/register controls and processing indicator |
| Result and graceful recovery UI | Implemented | Ambiguity, not-found, uncertain match, and guidance failure states |
| Registered-object retrieval and ambiguity resolution | Implemented | Weighted text retrieval; semantic embedding evaluation remains |
| Persistent registered-object storage | Tested | Account-scoped Firestore records and private Cloud Storage photos |
| Grounding DINO integration | Implemented | Cloud Run service works; candidate-recall evaluation remains |
| Fine-tuned Model A integration | Implemented | Siamese MobileNetV3 selects Grounding DINO candidates |
| Fine-tuned Gemini integration | Implemented | Confirmed target frame is sent for tuned spatial guidance |
| Temporal/frame acquisition strategy | Implemented | Periodic frames with two-of-three confirmation |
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

