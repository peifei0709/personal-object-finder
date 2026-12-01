# Personal Object Finder

CS 663 Project 2, Group 6  
Mustafa Khattak, Fei Pei, Ndeye Coumba

This is a working draft. TODO items need camera trials, screenshots, or final links.

## 1. Overview

Personal Object Finder is an Android application for blind and low-vision users. The user registers a personal item with a name, description, and at least one photo. During a search, the user describes the item and moves the phone camera around the room. The system identifies the intended registered item, looks for it in camera frames, and gives a short spoken location instruction.

## 2. Architecture

```text
User request -> registered-object retrieval -> selected object
                                                  |
Camera frame -> Grounding DINO -> candidate crops |
                              -> Siamese MobileNetV3
                              -> temporal confirmation
                              -> fine-tuned Gemini
                              -> text and spoken guidance
```

| Component | Responsibility | Location |
| --- | --- | --- |
| Registered-object retrieval | Select the user's saved object and handle ambiguity | Cloud Run API |
| Grounding DINO Tiny | Propose general object candidates | Cloud Run vision service |
| Fine-tuned Siamese MobileNetV3 | Match candidates to the personal object | Cloud Run vision service |
| Fine-tuned Gemini 3.5 Flash | Describe the confirmed object's location | Vertex AI |
| Android application | Camera input, recent-frame confirmation, UI, and speech | Mobile device |

## 3. Mobile application

The application includes account creation, registration, search, and a base-versus-tuned Gemini comparison screen. Registration requires one photo; up to five views are optional. Search accepts a natural-language description, so the user does not need to remember the exact saved name.

The camera samples frames while the user scans the room. A match must appear in at least two of the latest three processed frames. The app asks the user to keep scanning when the result is uncertain. After confirmation, Gemini generates one location sentence and Android reads it aloud.

TODO: Add final screenshots of registration, search, a successful result, and an uncertain result.

## 4. Cloud and storage

The Express API runs on Cloud Run. Firestore stores accounts, sessions, object metadata, and ownership. Registration images are stored in a private Cloud Storage bucket. Signed-in users can access only their own objects.

Grounding DINO and Siamese MobileNetV3 run in a separate Cloud Run service. The API sends confirmed scenes to the tuned Gemini endpoint for guidance.

## 5. Data

The project uses four data sources. Public datasets support model development and Gemini tuning; the final mobile tests use group-collected phone photos.

| Dataset | Use | Processing and split |
| --- | --- | --- |
| Washington RGB-D Object Dataset | Public bootstrap data for instance-labelled object matching | Selected household-object archives are downloaded by script, converted to image manifests, and split by capture sequence. The full dataset is not committed. |
| CORe50 | Additional multi-view data for Model A | A configured subset of 25 physical objects is sampled. Sessions are kept separate so training, validation, and test do not mix adjacent frames. |
| Visual Genome relationships | Multimodal Gemini supervised fine-tuning and held-out spatial evaluation | The script keeps household scenes and supported relations, draws the target box, creates concise guidance labels, removes invalid or flagged rows, and keeps image IDs disjoint across splits. |
| Group-collected phone photos | Application registration images and final real-camera tests | Photos cover body wash, body lotion, hand wash, brush cleanser, shampoo, and other daily objects. Reference views and scene views are separate. Tests include clutter, occlusion, distance, and absent-object cases. |

The Washington and CORe50 data support the Model A pipeline. The Visual Genome data provide reviewed spatial examples for Gemini tuning. Group phone images are used for the final application evaluation because public images do not reproduce phone blur, clutter, poor framing, or home environments.

| Gemini split | Examples |
| --- | ---: |
| Training | 100 |
| Validation | 22 |
| Held-out test | 31 |
| Unused reserve | 63 |

Personal photos and raw datasets are not committed to GitHub. The repositories contain the download, conversion, annotation, split, and validation scripts. Public-image source URLs and dataset terms are recorded in the model repository's dataset cards. Visual Genome annotations can be noisy, so generated rows are quality checked and human review is required before tuning upload.

## 6. Model A results

The Siamese model starts from MobileNetV3-Large. The staged run used 6,000 training pairs, trained the projection head first, then unfroze the last three feature blocks. Training loss fell from 0.7011 to 0.1948. The selected epoch reached 0.9993 validation F1 and 0.8083 test F1. Validation F1 selected the checkpoint and threshold.

| Model | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| Pretrained MobileNetV3 | 0.7653 | 0.8651 | 0.6287 | 0.7282 |
| Fully unfrozen pilot | 0.6007 | 0.5662 | 0.8607 | 0.6831 |
| Staged Siamese | 0.7637 | 0.6799 | 0.9967 | 0.8083 |

The staged model improved F1 by 0.0801 but produced 704 false positives. This is why the application does not accept a single matching frame. The model still needs testing with imperfect phone registration photos and unseen physical objects.

TODO: Add the learning curve and one success and failure example.

## 7. Gemini results

All three models below were evaluated on the same frozen 31-image test set. Detailed guidance requires the target name, scene region, spatial relation, reference object, and one-sentence format.

| Model | Target | Region | Relation | Reference | Detailed guidance |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base Gemini | 100.0% | 61.3% | 41.9% | 64.5% | 22.6% |
| Fine-tuned v1 | 6.5% | 0.0% | 45.2% | 74.2% | 0.0% |
| Fine-tuned v2 | 100.0% | 96.8% | 38.7% | 77.4% | 32.3% |

V2 improved detailed guidance by 9.7 percentage points over the base model. Its relation accuracy was 3.2 points lower, so spatial reasoning remains a weakness.

A preliminary four-photo phone test gave 75% complete-guidance accuracy for the base model and 50% for the tuned model. Four examples are not enough for a final conclusion.

TODO: Complete human review, add tuning screenshots, and expand the phone test set.

## 8. Grounding DINO

Grounding DINO uses a broad category phrase to propose boxes. The personalized matcher chooses among those candidates. If Grounding DINO misses the true object, later models cannot recover it.

TODO: Measure candidate recall under occlusion, clutter, low light, distance, and unusual viewpoints.

## 9. Full-system evaluation

Final tests must use the Android camera and previously unseen scenes. Each trial should record the object, registration condition, search condition, candidate detection, Model A result, Gemini result, response time, outcome, and first failure stage.

Required conditions include normal light, changed viewpoint, partial occlusion, poor framing, clutter, distance, similar objects, low light, and an unseen room arrangement.

Report success rate, false-confirmation rate, correct-rejection rate, average response time, and failures by stage. Include both successful and failed trials.

TODO: Run and summarize the real-camera trials.

## 10. Current limitations

Model A has high recall but weak precision. Gemini follows the requested format more consistently after tuning, but it still makes spatial-relation errors. Grounding DINO candidate recall and end-to-end phone performance have not been measured. The datasets cover few objects, rooms, and users.

## 11. Reproduction

1. Install Node.js 20 or later and Android Studio.
2. Clone the application repository and run `npm install`.
3. Open `apps/mobile/android` in Android Studio.
4. Complete Gradle sync, select a phone or emulator, and run `app`.

The model repository contains the data preparation, MobileNetV3 baseline, Siamese training, Gemini tuning, and evaluation scripts. Raw data and checkpoints are excluded from Git.

TODO: Verify the setup on a clean computer.

## 12. Video and presentation

TODO: Add the narrated YouTube link. The video must show the Android camera, an unseen example, a successful result, and a failure or recovery case. It should not show code or notebooks.

TODO: Prepare the final presentation covering the problem, architecture, models, data, training, application, results, failures, and lessons learned.

## References

1. S. Liu et al. "Grounding DINO: Marrying DINO with Grounded Pre-Training for Open-Set Object Detection." ECCV, 2024.
2. A. Howard et al. "Searching for MobileNetV3." ICCV, 2019.
3. G. Koch et al. "Siamese Neural Networks for One-shot Image Recognition." ICML Workshop, 2015.
4. R. Krishna et al. "Visual Genome: Connecting Language and Vision Using Crowdsourced Dense Image Annotations." IJCV, 2017.
5. University of Washington RGB-D Object Dataset. https://rgbd-dataset.cs.washington.edu/dataset/rgbd-dataset.php
6. Google Cloud Gemini image tuning documentation. https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning/image
