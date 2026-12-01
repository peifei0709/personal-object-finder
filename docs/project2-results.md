# Project 2 Results

I organized this page in the same order as the Canvas rubric. I still need to add the screenshots marked "Student screenshot required" after I download the final submission from Canvas.

## Submission checklist

| Canvas item | Current status | What is still needed |
| --- | --- | --- |
| Section 1.1 uploaded files | Not documented yet | Screenshot of the Project 2 files uploaded to Canvas |
| Section 1.2 extracted folder | Instructions ready | Screenshot of the extracted `temp` folder and its file tree |
| Section 1.3 Android Studio | Instructions ready | Screenshot of the submitted Android project open after Gradle Sync |
| Section 1.4 running app | App and Cloud Run are working | Screenshot of the app running from the clean submitted copy |
| Section 2 code descriptions | Ready | Review filenames after the final copy is uploaded |
| Section 3.1 app starting | Partial | Launcher icon and initial login screenshot |
| Section 3.2 app workflow | Mostly ready | Keep the registration, object-selection, scan, result, and recovery screenshots together |
| GitHub A testing | 10-image test record ready | Add the required training accuracy/loss curves |
| Section 4 comments | Ready | Update the final Cloud Run test result if it replaces the earlier 10-image result |
| Section 5 live demonstration | Not complete | Record the demo and add the unlisted video URL |

## Section 1 - Execution instructions

### 1.1 Canvas files

**Student screenshot required:** show every file uploaded to the Project 2 Canvas submission.

### 1.2 Clean extraction

1. Download the submitted zip from Canvas.
2. Extract it into a new folder named `temp`.
3. Confirm that `package.json`, `apps`, `docs`, and `README.md` are visible.

**Student screenshot required:** show the extracted directory tree inside `temp`.

### 1.3 Open in Android Studio

Open `temp\personal-object-finder\apps\mobile\android` in Android Studio and wait for Gradle Sync to finish.

**Student screenshot required:** show Android Studio with this copied project open.

### 1.4 Run the application

1. Start an Android emulator or connect an Android device with wireless debugging.
2. Select the device in Android Studio and press **Run**.
3. The submitted build uses the deployed Cloud Run API, so a local API is not required for the normal demonstration.

**Student screenshot required:** show the application running from the clean `temp` copy. If the API URL or another setting must be changed, include a screenshot of that step too.

## Section 2 - Code description

### Group-written application files

| File | Purpose and current state |
| --- | --- |
| `apps/mobile/App.tsx` | Main Android screen. It handles login, saved objects, registration photos, camera search, result boxes, and spoken directions. |
| `apps/mobile/app.json` | Expo application name, package identity, icons, and Android permissions. |
| `apps/mobile/package.json` | Packages and commands used by the mobile app. |
| `apps/mobile/tsconfig.json` | TypeScript settings for the mobile application. |
| `apps/api/src/app.ts` | API routes for login, registration, object search, Gemini fallback, and directions. |
| `apps/api/src/server.ts` | Starts the API server and loads its settings. |
| `apps/api/src/types.ts` | TypeScript types for users, objects, boxes, and API results. |
| `apps/api/src/retrieval.ts` | Finds the best saved object for the user's typed search. |
| `apps/api/src/vision.ts` | Sends photos to Grounding DINO and MobileNetV3 and returns their result. |
| `apps/api/src/gemini.ts` | Uses Gemini to check a result, find an object when needed, and write a short location sentence. |
| `apps/api/src/store.ts` | Lists the storage functions needed by the API. |
| `apps/api/src/dataStore.ts` | Saves test data locally during development. |
| `apps/api/src/firestoreStore.ts` | Saves deployed app data and photos in Google Cloud. |
| `apps/api/src/geminiTestPage.ts` | Test page used to compare two Gemini outputs. Users do not see this page in the app. |
| `apps/api/test/*.test.ts` | Tests for login, saved data, search, vision results, and Gemini. |
| `apps/api/package.json` | API dependencies and test, development, and build commands. |
| `apps/api/tsconfig*.json` | TypeScript settings for the API. |
| `package.json` and `package-lock.json` | Project commands and package versions. |

Expo generated most of the `apps/mobile/android` directory. We changed the Android settings and resources that our app needed. We did not write the Gradle or React Native dependency code. The submission does not include `node_modules`, build files, temporary screenshots, credentials, or local datasets.

## Data documentation

The project uses four data sources. Public datasets support model development and Gemini tuning; the final mobile tests use group-collected phone photos.

| Dataset | Use in this project | Processing and split |
| --- | --- | --- |
| Washington RGB-D Object Dataset | Public bootstrap data for instance-labelled object matching | Selected household-object archives are downloaded by script, converted to image manifests, and split by capture sequence. The full dataset is not committed. |
| CORe50 | Additional multi-view data for Model A | A configured subset of 25 physical objects is sampled. Sessions are kept separate: training, validation, and test sessions do not mix adjacent frames. |
| Visual Genome relationships | Multimodal Gemini supervised fine-tuning and held-out spatial evaluation | The preparation script keeps household scenes and supported relations, draws the target box, creates concise guidance labels, removes invalid or flagged rows, and keeps image IDs disjoint across splits. Source image terms and URLs are retained in the dataset manifest. |
| Group-collected phone photos | Application registration images and final real-camera tests | Photos cover body wash, body lotion, hand wash, brush cleanser, shampoo, and other daily objects. Reference views and scene views are kept separate. Test images include clutter, occlusion, distance, and absent-object cases. |

No public dataset archive, credential, or raw private photo collection is committed to GitHub. The repositories contain the download, conversion, annotation, split, and validation scripts. Images used for the final report are consent-safe examples without unnecessary personal information.

The main limitations are that public datasets do not fully match phone-camera conditions, Visual Genome labels can be noisy, and the group phone set is still small. Final evaluation therefore uses held-out phone scenes and reports both successful and failed cases.

## Section 3 - Testing

### 3.1 Starting the application

**Student screenshot required:** show the launcher icon and the initial login screen.

### 3.2 Main workflow

Capture one screenshot for each stage:

1. Create an account or log in.
2. Register an object with multiple reference photos.
3. Choose the object from **My registered objects**. The photos are useful when the user does not remember the saved name.
4. Start camera search.
5. Show a successful red-box result and the spoken location guidance.
6. Show one uncertain or not-found recovery message.

#### Registration with two views

The object name and description are filled in, and the front and back photos are ready before registration.

![Two reference photos](evidence/3.2-registration-two-photos.jpg)

#### Registration completed

The confirmation message shows that the object was saved to the account.

![Registration completed](evidence/3.3-registration-success.jpg)

#### Select a saved object

The saved Body lotion appears as a card with its reference photo, name, and description. The user can tap the card instead of remembering its exact name.

![Saved object selection](evidence/3.4-saved-object-selection.jpg)

#### Scan and final result

The first screenshot shows the app checking camera frames. The final screenshot shows the correct red box around the registered bottle and gives a detailed location using the nearby blue and yellow bottles.

![Scan in progress](evidence/3.5-scan-in-progress.png)

![Successful scan with guidance](evidence/3.6-scan-success-guidance.jpg)

All 16 API tests pass. The mobile app and API also pass their TypeScript checks. I also tested 10 new photos: three Shampoo scenes, three Hand wash scenes, three Brush cleanser scenes, and one scene where the target was absent. The saved input and result images are in `results/final-image-tests`.

The [10-image test record](../results/final-image-tests/README.md) links the input photos to the red boxes from Grounding DINO and MobileNetV3 and the green boxes from Gemini. The contact sheets show all ten cases together. Wrong boxes are included as failures, not removed from the results.

![Vision model boxes for 10 test images](../results/final-image-tests/final-image-tests-contact-sheet.jpg)

![Gemini boxes for 10 test images](../results/final-image-tests/gemini-location-contact-sheet.jpg)

Gemini made the correct present/absent decision in 10/10 photos. After I checked the returned box, 6/10 results were useful enough to guide a user. Some boxes were too large or pointed at a nearby bottle. Gemini took about 3.3 seconds per photo in this test. The local two-model service was less reliable and produced a false positive on the target-absent photo.

## Section 4 - Completion comments

The app still follows our proposal. It is made for blind and low-vision users who need help finding their own objects. The current version has an Android interface, saved accounts, multi-view registration, Grounding DINO, a fine-tuned MobileNetV3 model, and Gemini guidance.

The basic workflow works. A user can choose a saved object by photo, scan the room, hear the current status, and get a red location box. If the two vision models cannot confirm the object, the app sends one localization request to Gemini. It does not keep calling Gemini for every frame.

There are still several problems. MobileNetV3 sometimes mixes up bottles with similar shapes. Grounding DINO may return a box that is too large, and the models have more trouble when an object is rotated or partly covered. Cloud Run also takes longer when the service is cold. Gemini fixed some wrong local results, but a few Gemini boxes were also wrong. The recorded final result is 6 useful results out of 10 trials.

## Section 5 - Live YouTube demonstration

In the live video:

1. State that the target users are blind and low-vision people.
2. Log in and show that previously registered objects remain under the account.
3. Register one object from more than one angle.
4. Select a saved object by its photo and run camera search.
5. Show one successful box and spoken result, then one recovery case.
6. Say the measured result aloud: "The system gave a useful result in 6 out of 10 held-out trials." The main failure was choosing a nearby bottle or container in a crowded scene.

**Student action required:** add the unlisted YouTube URL here before submission.
