# Code guide

## Application source

| File | Purpose |
| --- | --- |
| apps/mobile/App.tsx | Accounts, saved-photo selection, registration, upload, voice, and native camera launch |
| apps/mobile/android/app/src/main/java/edu/cs663/objectfinder/MainActivity.kt | React Native activity |
| apps/mobile/android/app/src/main/java/edu/cs663/objectfinder/MainApplication.kt | Registers the native camera bridge |
| apps/mobile/android/app/src/main/java/edu/cs663/objectfinder/ObjectTrackingPackage.kt | Opens native camera tracking and exposes the API/model variant |
| experiments/native-tracking/app/src/main/java/edu/cs663/objectfinder/nativetracking/MainActivity.java | Camera capture, model requests, final-box handling, speech, rescan, and replay |
| experiments/native-tracking/app/src/main/java/edu/cs663/objectfinder/nativetracking/TemplateTracker.java | On-device multi-scale template tracking |
| experiments/native-tracking/app/src/androidTest/java/edu/cs663/objectfinder/nativetracking/TrackerTest.java | Synthetic movement, missed-frame, and rejection tests |

## API source

| File | Purpose |
| --- | --- |
| apps/api/src/app.ts | Authenticated object, image, frame, and guidance routes |
| apps/api/src/server.ts | Starts the API and selects storage/model adapters |
| apps/api/src/types.ts | Shared registered-object types |
| apps/api/src/dataStore.ts | Storage interface |
| apps/api/src/store.ts | Local SQLite store and account/session handling |
| apps/api/src/firestoreStore.ts | Firestore metadata and private reference-image storage |
| apps/api/src/retrieval.ts | Saved-object text retrieval and ambiguity handling |
| apps/api/src/vision.ts | SAM/DINOv2 HTTP adapter and explicit disconnected state |
| apps/api/src/gemini.ts | Base/tuned guidance, reference verification, and box checks |
| apps/api/src/geminiTestPage.ts | Developer-only model comparison page |
| apps/api/test/auth.test.ts | Accounts, ownership, optional description, and deletion |
| apps/api/test/gemini.test.ts | Guidance, reference views, box validation, and model routing |
| apps/api/test/retrieval.test.ts | Retrieval and ambiguity checks |
| apps/api/test/store.test.ts | Storage and multiple reference views |
| apps/api/test/vision.test.ts | Passing scenes and all reference views to vision |

## Scripts and configuration

| File | Purpose |
| --- | --- |
| scripts/sam-trial-proxy.mjs | Connects a signed-in app to computer vision and the cloud API; explicit Base Gemini guidance |
| scripts/smoke-app.mjs | End-to-end fixed-input check with model identity recorded |
| scripts/keep-test-computer-awake.ps1 | Temporary prevention of automatic sleep during remote tests |
| scripts/build-project2-reports.py | Builds the three report PDFs from saved evidence |
| apps/mobile/android/app/build.gradle | Native dependencies, yellow package, and optional HTTPS API override |
| apps/mobile/android/app/src/main/AndroidManifest.xml | Permissions and registered activities |
| apps/mobile/app.json | Expo name, icon, and application settings |
| apps/mobile/package.json | Mobile dependencies and commands |
| apps/api/package.json | Backend dependencies and commands |
| package.json / package-lock.json | Workspace commands and reproducible Node dependencies |
| apps/api/tsconfig.json / tsconfig.build.json | Backend type checking and build |
| apps/mobile/tsconfig.json | Mobile type checking |

Gradle wrapper files, root Android Gradle configuration, styles, splash assets, and standard launcher resources are generated project scaffolding. The baseline launcher drawable is the yellow/orange comparison icon. The checked-in keystore is the standard development key, not a production signing key. Build outputs, local SDK paths, and dependencies are excluded.

Model preparation, training, tuning configuration, and evaluation belong to [repository 2](https://github.com/peifei0709/personal-object-finder-models).
