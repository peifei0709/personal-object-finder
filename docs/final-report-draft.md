# Personal Object Finder

CS 663 Project 2, Group 6  
Mustafa Khattak, Fei Pei, Ndeye Coumba

The report is ready for the available results. The video link and final presentation still need to be added after recording them.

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

The report evidence includes registration, registration success, saved-object selection, scan progress, and a scan result in `docs/evidence/`. These screenshots come from the Android tablet test.

![Registration with two reference photos](evidence/3.2-registration-two-photos.jpg)

![Saved object selection](evidence/3.4-saved-object-selection.jpg)

![Scan in progress](evidence/3.5-scan-in-progress.png)

![Scan result and spoken guidance](evidence/3.6-scan-success-guidance.jpg)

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

The staged model improved F1 by 0.0801 but produced 704 false positives. The application therefore confirms a match across recent frames and sends the scene to Gemini for the final location result.

![Model A training curves](evidence/model-results/model-a-training-curves.png)

The model result contact sheets show both useful and failed predictions. The red sheet records the Grounding DINO and MobileNetV3 stage. The green sheet records Gemini's final check.

### One image through the three stages

The following example uses a water bottle scene from the Drive test set. The first image shows the candidate boxes proposed by Grounding DINO. The second shows the candidate selected by the MobileNetV3 matcher and its score. The last image shows the final Gemini location box. This example is also useful as a failure case: the local matcher selected a large, imprecise box, while Gemini returned a more focused final location.

![Grounding DINO candidates](../results/three-stage-example/01-grounding-dino-candidates.jpg)

![MobileNetV3 selected candidate](../results/three-stage-example/02-mobilenetv3-selected.jpg)

![Gemini final location](../results/three-stage-example/03-gemini-final.jpg)

![Two-model test results](evidence/model-results/two-model-test-contact-sheet.jpg)

![Gemini test results](evidence/model-results/gemini-test-contact-sheet.jpg)

## 7. Gemini results

All three models below were evaluated on the same frozen 31-image test set. Detailed guidance requires the target name, scene region, spatial relation, reference object, and one-sentence format.

| Model | Target | Region | Relation | Reference | Detailed guidance |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base Gemini | 100.0% | 61.3% | 41.9% | 64.5% | 22.6% |
| Fine-tuned v1 | 6.5% | 0.0% | 45.2% | 74.2% | 0.0% |
| Fine-tuned v2 | 100.0% | 96.8% | 38.7% | 77.4% | 32.3% |

V2 improved detailed guidance by 9.7 percentage points over the base model. Its relation accuracy was 3.2 points lower, so spatial reasoning remains a weakness.

A preliminary four-photo phone test gave 75% complete-guidance accuracy for the base model and 50% for the tuned model. Four examples are not enough for a final conclusion, so the larger ten-image phone test is reported separately below.

## 8. Grounding DINO

Grounding DINO uses a broad category phrase to propose boxes. The personalized matcher chooses among those candidates. If Grounding DINO misses the true object, later models cannot recover it.

The candidate stage is affected by clutter, occlusion, low light, distance, and unusual viewpoints. The final Gemini step can reject some false candidates, but it cannot recover an object that is missing from the input frame.

## 9. Full-system evaluation

Final tests must use the Android camera and previously unseen scenes. Each trial should record the object, registration condition, search condition, candidate detection, Model A result, Gemini result, response time, outcome, and first failure stage.

Required conditions include normal light, changed viewpoint, partial occlusion, poor framing, clutter, distance, similar objects, low light, and an unseen room arrangement.

Report success rate, false-confirmation rate, correct-rejection rate, average response time, and failures by stage. Include both successful and failed trials.

The ten-image phone evaluation used three shampoo scenes, three hand-wash scenes, three brush-cleanser scenes, and one image without the requested target. Gemini made the correct present/absent decision in 10/10 images. After checking the returned box and location sentence, 6/10 results were useful. The average Gemini request took about 3.3 seconds. The failures were mostly large boxes or a nearby bottle selected in a crowded scene.

An additional Cloud Run smoke test used ten Drive scenes. Nine requests returned `matched`; one chair request returned a 502 location-fallback error. This was recorded separately from the held-out ten-image result because it used a different set and did not have the same manual box review.

## 10. Current limitations

Model A has high recall but weak precision. Gemini follows the requested format more consistently after tuning, but it still makes spatial-relation errors. Grounding DINO candidate recall and end-to-end phone performance have not been measured. The datasets cover few objects, rooms, and users.

## 11. Reproduction

1. Install Node.js 20 or later and Android Studio.
2. Clone the application repository and run `npm install`.
3. Open `apps/mobile/android` in Android Studio.
4. Complete Gradle sync, select a phone or emulator, and run `app`.

The model repository contains the data preparation, MobileNetV3 baseline, Siamese training, Gemini tuning, and evaluation scripts. Raw data and checkpoints are excluded from Git.

The normal Android build uses the deployed Cloud Run API by default. A clean setup still needs Node.js, Android Studio, an Android device or emulator, and the API URL from the app configuration.

## 12. Video and presentation

The narrated YouTube link still needs to be added after recording. The video must show the Android camera, an unseen example, a successful result, and a failure or recovery case. It should not show code or notebooks.

The final presentation still needs to cover the problem, architecture, models, data, training, application, results, failures, and lessons learned.

## References

1. S. Liu et al. "Grounding DINO: Marrying DINO with Grounded Pre-Training for Open-Set Object Detection." ECCV, 2024.
2. A. Howard et al. "Searching for MobileNetV3." ICCV, 2019.
3. G. Koch et al. "Siamese Neural Networks for One-shot Image Recognition." ICML Workshop, 2015.
4. R. Krishna et al. "Visual Genome: Connecting Language and Vision Using Crowdsourced Dense Image Annotations." IJCV, 2017.
5. University of Washington RGB-D Object Dataset. https://rgbd-dataset.cs.washington.edu/dataset/rgbd-dataset.php
6. Google Cloud Gemini image tuning documentation. https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning/image
