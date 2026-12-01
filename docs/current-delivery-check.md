# Project 2 delivery status

This follows the teacher's supplied Final Deliverables and Canvas rubric. The current app is the yellow-icon SAM + pretrained DINOv2 + Base Gemini version.

| Deliverable | Prepared | Remaining |
| --- | --- | --- |
| 1. Application source | Android, API, native tracker, setup, code guide | Clean-download execution screenshots |
| 2. Model development source | InsDet head experiment, Gemini tuning, baseline comparisons, preparation | Restore or reproduce weights for experiments |
| 3. Data Documentation | [PDF](../output/pdf/current/03_Data_Documentation.pdf) | Review collection counts if photos change |
| 4. Model Results | [PDF](../output/pdf/current/04_Model_Results.pdf) | TensorBoard/console screenshots; new camera scoring |
| 5. System Documentation | [PDF](../output/pdf/current/05_System_Documentation.pdf) | Video URL and measured final system outcomes |

## Criteria that remain incomplete

| Criterion | Status |
| --- | --- |
| Trained vision model integrated in current app | Not met: current app uses pretrained DINOv2 |
| Fine-tuned Gemini integrated in current app | Not met: current app uses Base Gemini |
| Distinct additional model | SAM provides candidate masks |
| Three-model information flow | SAM, DINOv2, Base Gemini; fixed-input check passes |
| Real camera input and useful UI | Implemented; final trial scoring pending |
| Full-system success and timing | Not yet measured on new frozen camera trials |
| Failures under varied conditions | Diagnostic examples exist; final condition-labelled trials remain |
| Narrated actual-camera video | URL pending |
| Presentation | Existing draft needs to describe the current yellow runtime and experiments separately |

Keep InsDet, Visual Genome, and group photos as the documented development/evaluation sources. Only group references/scenes enter current app use. Training experiments do not establish that fine-tuned models are integrated.

Capture the final uploaded/downloaded code, temp folder, Android Studio, and running app. Record correct target, usable box, guidance, response time, first failing stage, and recovery in new camera trials. Keep failed cases.
