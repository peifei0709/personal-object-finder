# Final image tests

I tested 10 new photos that were not used as the scene images during registration. The set has three Shampoo photos, three Hand wash photos, three Brush cleanser photos, and one photo where the requested object is absent.

The red contact sheet is the result from Grounding DINO and MobileNetV3. The green contact sheet is Gemini's second check using the registration photo and the scene photo.

| Test | Expected | Gemini decision | Manual location check |
| --- | --- | --- | --- |
| Shampoo 1 | present | matched | correct |
| Shampoo 2 | present | matched | usable, but the box is large |
| Shampoo 3 | present | matched | wrong location |
| Hand wash 1 | present | matched | usable, but the box is large |
| Hand wash 2 | present | matched | wrong location |
| Hand wash 3 | present | matched | correct |
| Brush cleanser 1 | present | matched | correct |
| Brush cleanser 2 | present | matched | wrong location |
| Brush cleanser 3 | present | matched | wrong location |
| Object-absent photo | absent | no candidate | correct |

Gemini made the correct present/absent decision for 10/10 photos. After checking whether the returned box was useful, the full result was usable in 6/10 tests. The average Gemini request took about 3.3 seconds. The two-model vision service often returned a box around a nearby object, and it also returned a false positive for the object-absent photo. This is why the app should treat Gemini as the final check instead of showing every local-model box immediately.

Files:

- `final-image-tests-contact-sheet.jpg`: red boxes from the two-model vision service
- `gemini-location-contact-sheet.jpg`: green Gemini boxes and the absent-object result
- `gemini-01.jpg` through `gemini-10.jpg`: full-size result images
- `final-image-tests-*.json` and `gemini-location-*.json`: raw responses and timing

