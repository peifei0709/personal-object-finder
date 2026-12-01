# 3. Data Documentation

Personal Object Finder | CS 663 Project 2 | Group 6

Mustafa Khattak, Fei Pei, Ndeye Coumba

## Datasets

| Dataset | Purpose | Split and preparation |
| --- | --- | --- |
| InsDet | DINOv2 matching-head training | 12,000 training, 1,000 validation, and 4,000 test pairs. Labels identify the same physical item or different items. Cut-and-paste augmentation is training-only. |
| Visual Genome | Detailed Gemini v2 tuning | 100 training, 22 validation, and 31 test examples. Household scenes have a marked target and a location-answer label. |
| Group phone photos | Registration and scene tests | The downloaded Drive collection has 39 reference and 36 scene photos. Ten scenes form the latest diagnostic comparison. None trained the DINOv2 head. |

These sources cover development and evaluation. The current yellow app uses group reference/scene photos with pretrained models. InsDet and Visual Genome support the separate training experiments in Part 4.

## Collection and processing

InsDet supplies reference views and annotated scene boxes. We make same-item pairs and different-item hard negatives. Visual Genome supplies household relationships; invalid boxes and automatically flagged labels are excluded. Our phone photos show daily items from different angles, among clutter, and with partial occlusion. File names and a manifest link scenes to references.

We apply EXIF orientation and convert HEIC sources for evaluation. SAM processes scenes at up to 768 pixels on the long side. Its masks produce square foreground crops for reference matching.

## Splits and limitations

DINOv2 split image paths do not overlap, but object identities are shared and near-duplicates have not been fully audited. Profile-image validation differs from scene-crop testing. Visual Genome image IDs are separated across tuning and test; automatic checks do not guarantee correct relationship labels.

The ten Drive scenes were previously inspected during development. They are diagnostic examples, not a new unseen final test set. New camera arrangements are still needed for final system testing.

## Sources and privacy

- InsDet: https://github.com/shenqq377/instance_detection_challenge
- Visual Genome: https://visualgenome.org/api/v0
- Phone photos: collected and supplied by the group through Google Drive.

Retain attribution and check source-image terms before redistribution. Raw datasets, private photo collections, credentials, and weights stay outside Git. Account photos are private; deleting a registered item removes its metadata and reference photos.
