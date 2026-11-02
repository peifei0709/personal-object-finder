# Implementation plan

## Phase 1 - vertical slice

- Register an object with one imperfect photo and text description.
- Retrieve registered objects from a natural-language request.
- Ask the user to clarify when multiple objects match.
- Capture or select a real phone-camera image and send it to the backend.
- Return a mock result so the mobile/backend workflow can be tested immediately.

## Phase 2 - model integration

- Add Grounding DINO candidate generation.
- Add pretrained MobileNetV3 embedding baseline.
- Replace the baseline with the fine-tuned Siamese matcher.
- Keep Grounding DINO queries broad so candidate recall is not reduced by overly specific attributes.
- Retain the strongest results across the latest five sampled frames.
- Require a confidence threshold and repeated evidence before announcing a match.

## Phase 3 - guidance and accessibility

- Fine-tune Gemini using marked-target scenes and concise guidance labels.
- Restrict evaluation to a defined spatial vocabulary: left, right, above, below, on, next to, and in front of.
- Add text-to-speech output.
- Add optional speech-to-text input without making speech mandatory.
- Add recovery instructions for no candidate, uncertain match, and insufficient registration information.

## Phase 4 - evaluation

- Compare pretrained MobileNetV3 embeddings with the fine-tuned Siamese matcher.
- Evaluate difficult positive pairs and hard negative pairs separately.
- Measure Grounding DINO candidate recall under occlusion, partial views, low light, clutter, distance, and unusual viewpoints.
- Compare base Gemini with fine-tuned Gemini.
- Report full-system success rate, response time, false confirmation rate, correct rejection rate, and first failing stage.
- Include both successful and failed real-camera trials.

