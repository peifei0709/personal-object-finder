# Implementation and remaining work

| Area | Current behavior |
| --- | --- |
| Registration | Account-owned items, 1–5 reference views, optional description, deletion |
| Search | Choose a saved photo; camera or upload |
| Vision | SAM masks and DINOv2 reference matching |
| Guidance | Base Gemini through the yellow proxy; final box validation |
| Accessibility | Spoken actions/results, repeat, saved-location replay |
| Tracking | On-device template matching; announce loss and rescan |
| Remote test | Independent yellow APK through HTTPS to computer GPU |

Still needed: scored new camera trials, per-stage failure counts, end-to-end timing, clean-copy execution screenshots, and a narrated demonstration.

The matching head was trained on InsDet. Detailed Gemini v2 used Visual Genome. Group photos are references and scene tests. The yellow app is the pretrained/base comparison.

