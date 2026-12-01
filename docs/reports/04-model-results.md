# 4. Model Results

Personal Object Finder | CS 663 Project 2 | Group 6

## Training results

These are development experiments. The current yellow app uses pretrained DINOv2 and Base Gemini; it does not use the trained head or tuned Gemini. SAM remains pretrained. The DINOv2 backbone was frozen during head training.

| Model | Training setup | Recorded result |
| --- | --- | --- |
| DINOv2 matching head | 384-dimensional residual projection; 15 epochs; AdamW; learning rate 0.0003; batch 256; seed 663 | BCE loss fell from 0.7100 to 0.0784. Selected epoch: 15. |
| Gemini detailed-guidance v2 | Visual Genome multimodal SFT; 40 epochs; adapter size 2; learning-rate multiplier 1 | Cloud job succeeded. Final checkpoint: epoch 40, step 84. |

![DINOv2 training loss and validation F1](assets/dinov2-curves.png)

The saved head history supports this graph. TensorBoard events were exported after training. The TensorBoard interface screenshot and Gemini tuning-console curve/job screenshots still need to be attached; no Gemini loss values are invented here.

## Validation results

Each model selects its threshold on the same 1,000 validation pairs, then keeps it fixed for testing.

| Model | Accuracy | F1 | Threshold |
| --- | --- | --- | --- |
| Pretrained DINOv2 | 0.9610 | 0.9615 | 0.7145 |
| Trained matching head | 0.9910 | 0.9911 | 0.5851 |

## Test results and metrics

Both versions use the same 4,000 test pairs.

| Model | Accuracy | Precision | Recall | F1 |
| --- | --- | --- | --- | --- |
| Pretrained DINOv2 | 0.5998 | 0.9926 | 0.2010 | 0.3343 |
| Trained matching head | 0.7173 | 0.9844 | 0.4415 | 0.6096 |

F1 improved, but recall remains low. These are image-pair scores, not mobile task-success rates. Precision measures correct accepted matches; recall measures recovered genuine matches; F1 balances both.

## Base Gemini vs. Fine-Tuned Gemini

Both models use the same 31 held-out marked images, prompts, and scoring rules.

| Metric | Base | Fine-tuned v2 |
| --- | --- | --- |
| Target name | 100.0% | 100.0% |
| Image region | 61.3% | 96.8% |
| Spatial relation | 41.9% | 38.7% |
| Reference object | 64.5% | 77.4% |
| Detailed guidance | 22.6% | 32.3% |

![Base and tuned Gemini comparison](assets/gemini-comparison.png)

Detailed guidance requires the correct target, region, relation, reference object, and one-sentence format. It improved by 9.7 percentage points, while relation accuracy fell by 3.2 points. Marked-image scores assume the target is already selected.

## Ten Drive scenes

Pretrained and trained DINOv2 rank the same SAM crops and choose the same candidate in 7/10 scenes. They differ on book, body lotion, and hand wash. Both Gemini variants completed ten diagnostic requests with the same inputs.

<!-- DRIVE_TABLE -->

Only 4/10 experimental head scores pass 0.5851. This is separate from the current app's pretrained matching route. Base returns valid box geometry in 10/10 cases and tuned Gemini in 9/10. Valid geometry and model match responses are not accuracy labels. Full manual scoring and new camera trials remain.

## Successful examples

The candy-bag final box encloses the item and its guidance names the floor location.

![Candy bag: reference, SAM, trained DINOv2, tuned Gemini](assets/candy-stages.jpg)

The body-wash result locates the bottle inside the storage container.

![Body wash: reference and tuned result](assets/bodywash-example.jpg)

## Failure examples

For lotion, the trained head selects the correct bottle, but tuned Gemini boxes a different bottle and returns match.

![Lotion: reference, correct matching crop, wrong tuned box](assets/lotion-failure.jpg)

Another tuned response returns [248, 656, 383, 0], with reversed horizontal edges. The API rejects it. Other weaknesses include occlusion, similar containers, profile-to-scene domain shift, and incorrect spatial relationships. Training helped controlled pair scores but did not consistently improve real-scene behavior.
