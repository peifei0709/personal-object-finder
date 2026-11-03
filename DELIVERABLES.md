# CS 663 delivery checklist

Status values: `Not started`, `In progress`, `Implemented`, `Tested`, `Documented`, `Delivered`.

## Repository 1 - mobile application and integrated system

| Requirement | Status | Evidence / next action |
| --- | --- | --- |
| Functional Android application | Tested | Android emulator build and launch verified on 2026-11-02 |
| Real camera acquisition | Implemented | Registration and search-frame capture implemented; real-phone testing remains |
| User task control and processing state | Implemented | Search/register controls and processing indicator |
| Result and graceful recovery UI | In progress | Retrieval ambiguity and not-found states exist; model confidence recovery remains |
| Registered-object retrieval and ambiguity resolution | Implemented | Weighted text retrieval; semantic embedding evaluation remains |
| Persistent registered-object storage | Implemented | SQLite-backed object store |
| Grounding DINO integration | Not started | Implement candidate detection service and candidate-recall evaluation |
| Fine-tuned Model A integration | Not started | Begin with pretrained MobileNetV3 baseline |
| Fine-tuned Gemini integration | Not started | Define guidance vocabulary and tuning data |
| Temporal/frame acquisition strategy | In progress | Single search-frame path exists; periodic sampling and five-frame history remain |
| Spoken accessible guidance | Not started | Add Android text-to-speech after guidance integration |
| Installation and reproduction documentation | In progress | README exists and must be expanded with model services |

## Repository 2 - model development

| Requirement | Status | Evidence / next action |
| --- | --- | --- |
| Separate model repository | Implemented | [`personal-object-finder-models`](https://github.com/peifei0709/personal-object-finder-models) contains the public-data pipeline and pretrained baseline |
| Model A training/fine-tuning | Not started | Siamese MobileNetV3 with difficult positive and hard-negative pairs |
| Pretrained Model A baseline | Tested | Six-instance Washington RGB-D pilot: 0.7653 test accuracy and 0.7282 F1 on 3,000 held-out pairs; results in the model repository |
| Gemini fine-tuning | Not started | Marked-target scenes with concise spatial labels |
| Base Gemini comparison | Not started | Evaluate identical held-out scenes |
| Data preparation and split scripts | Implemented | Washington RGB-D downloader, session manifest, positive pairs, and same-category hard negatives |
| Quantitative model evaluation | Not started | Accuracy, precision, recall, F1, curves, successes and failures |

## Documentation report PDF

| Requirement | Status |
| --- | --- |
| Project overview and intended users | In progress |
| Final architecture diagram and component data flow | In progress |
| Data source, collection, annotations, splits, limitations and bias | Not started |
| Model A specifications and comparison | Not started |
| Fine-tuned Gemini specifications and comparison | Not started |
| Additional model specifications | Not started |
| Mobile GUI and accessibility specifications | In progress |
| Cloud/backend specifications | In progress |
| Full-system testing and error propagation | Not started |
| Outcomes, failures and limitations | Not started |
| Reproduction instructions | In progress |
| Report link from Repository 1 README | Not started |

## Remaining final delivery items

- Narrated YouTube demonstration using the actual mobile camera and previously unseen examples.
- Final presentation: problem, users, architecture, models, data, training, application, evaluation, results, failures, and lessons.
- GitHub Issues, project tasks, meaningful weekly commits, and identifiable contributions from every member.

