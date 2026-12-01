# 4. Model Results

https://github.com/peifei0709/personal-object-finder

Fei Pei, Mustafa Khattak, Ndeye Coumba

Personal Object Finder | CS 663 Project 2 | Group 6

## Training results

This report presents results for the trained DINOv2 matching head and fine-tuned Gemini, with pretrained models used for comparison. It covers the fine-tuned configuration described in Part 5. SAM remains pretrained, and the DINOv2 backbone was frozen during matching-head training.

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

## Ten Drive scenes

Pretrained and trained DINOv2 rank the same SAM crops and choose the same candidate in 7/10 scenes. They differ on book, body lotion, and hand wash. Both Gemini variants completed ten diagnostic requests with the same inputs.

<!-- DRIVE_TABLE -->

Only 4/10 trained-head scores pass the validation-selected threshold of 0.5851. These diagnostic trials also evaluate below-threshold candidates for Gemini review. Base returns valid box geometry in 10/10 cases and tuned Gemini in 9/10. Valid geometry and model match responses are not accuracy labels. Full manual scoring and new camera trials remain.

## Successful examples

The candy-bag final box encloses the item and its guidance names the floor location.

![Candy bag: reference, SAM, trained DINOv2, tuned Gemini](assets/candy-stages.jpg)

DINOv2 selects the white spray bottle, but Gemini corrects the final box to the registered blue lotion bottle behind the lamp. The box recovers the target; the location sentence still needs review.

![Lotion recovery: reference, SAM, DINOv2, and Gemini](assets/lotion-recovery-stages.png)

This supplied stage screenshot is a qualitative example, separate from the scored 31-image Gemini comparison below.

## Failure examples

DINOv2 and Gemini select the black-lid jar. The reference shows a clear rectangular container, so the final result does not match the registered item. Gemini does not correct the earlier selection error.

![Wrong container: reference, SAM, DINOv2, and Gemini](assets/container-mismatch-stages.png)

Another tuned response returns [248, 656, 383, 0], with reversed horizontal edges. The API rejects it. Other weaknesses include occlusion, similar containers, profile-to-scene domain shift, and incorrect spatial relationships. Training helped controlled pair scores but did not consistently improve real-scene behavior.

## Base Gemini vs. Fine-Tuned Gemini Comparison

We tested both models on the same 31 held-out Visual Genome images, using the same prompts and scoring rules.

| Metric | Base Gemini | Fine-Tuned Gemini |
| --- | --- | --- |
| Correct target name | 100.0% | 100.0% |
| Correct image region | 61.3% | 96.8% |
| Correct spatial relationship | 41.9% | 38.7% |
| Correct nearby landmark | 64.5% | 77.4% |
| Complete location guidance | 22.6% | 32.3% |

![Base and fine-tuned Gemini comparison](assets/gemini-comparison.png)

Fine-tuning improved image-region and landmark accuracy. Complete location guidance increased by 9.7 percentage points. However, spatial-relationship accuracy decreased, so the tuned model did not improve every part of the task.

These test images already had the target marked. The results measure location descriptions, not the complete camera-search workflow. Base Gemini is the comparison baseline for the fine-tuned model.
