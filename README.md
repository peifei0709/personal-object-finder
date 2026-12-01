# Personalized Object Finder

Project 2 rubric evidence and the remaining screenshot checklist are in [docs/project2-results.md](docs/project2-results.md).

An accessible mobile computer-vision system that helps blind and low-vision users locate a specific registered personal object.

## Current milestone

This repository contains an integrated cloud/mobile system:

- a text-first object registration and semantic-search API;
- ambiguity handling when several registered objects match a request;
- account-scoped Firestore metadata and private Cloud Storage reference images;
- an Expo mobile interface for registration and search;
- selection of a retrieved object followed by real camera-frame acquisition;
- Cloud Run Grounding DINO candidate detection and fine-tuned MobileNetV3/Siamese matching;
- temporal confirmation followed by fine-tuned Gemini spatial guidance and spoken output.

## Architecture

```text
One required registration photo + optional extra views + typed description
                         |
                         v
       Object database: ID, metadata, image, embedding

Natural-language request
          |
          v
Registered-object retrieval ---- ambiguous? ---> user clarification
          |
          v
Selected object ID/reference embedding
          |
          +---------------------------+
                                      v
Camera frame -> Grounding DINO -> candidate crops -> Siamese matcher
                                                    |
                                                    v
                              confidence/temporal application logic
                                   |                |
                    3 failed frames|                |confirmed match
                                   v                v
                    one Base Gemini fallback   tuned Gemini guidance
                                                    v
                                              speech output
```

## Run the API

```powershell
npm install
npm run dev:api
```

The API starts at `http://localhost:3000`. Check it with:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

The API requires Node.js 22 or later. Local development uses `data/objects.db`. Cloud Run uses Firestore when `OBJECT_IMAGE_BUCKET` is set and stores private registration images in that Cloud Storage bucket.

To enable the base and fine-tuned Gemini comparison locally, authenticate Application Default Credentials and set the model configuration before starting the API:

```powershell
gcloud auth application-default login
$env:GOOGLE_CLOUD_PROJECT='nimble-alpha-511121-q9'
$env:VERTEX_LOCATION='us'
$env:BASE_MODEL='gemini-3.5-flash'
$env:TUNED_ENDPOINT='projects/847271842583/locations/us/endpoints/6120145602991882240'
npm run dev:api
```

Open `http://localhost:3000/gemini-test` to upload a marked image and compare both models. Cloud Run uses its assigned service account instead of a downloaded service-account key.

## Run the mobile app

Set `EXPO_PUBLIC_API_URL` to the computer's LAN address, not `localhost`, when using a physical phone.

```powershell
$env:EXPO_PUBLIC_API_URL='http://192.168.1.10:3000'
npm run start --workspace @object-finder/mobile
```

### Android Studio

The generated native Android project is located at `apps/mobile/android`.

1. Open Android Studio and choose **Open**.
2. Select `E:\2026Fall\CS663\personal-object-finder\apps\mobile\android`.
3. Wait for Gradle sync to finish.
4. Start an emulator or connect an Android phone with USB debugging enabled.
5. Run the `app` configuration.

For the app to reach the API, start the backend first. A physical phone must use the computer's LAN IP. An Android emulator can use `http://10.0.2.2:3000`. The API URL is read from `EXPO_PUBLIC_API_URL` when the JavaScript bundle is produced.

## API endpoints

- `GET /health`
- `GET /objects`
- `POST /objects`
- `POST /objects/search`
- `POST /search/frame`
- `POST /search/locate` — one Base Gemini reference-to-scene fallback after three unsuccessful local-model frames
- `POST /search/guidance` — fine-tuned Gemini guidance after temporal match confirmation
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`
- `POST /api/gemini` — base Gemini multimodal inference
- `POST /api/fine-tuned-gemini` — fine-tuned Gemini multimodal inference
- `GET /gemini-test` — browser comparison page

## Repository split

The course requires two final repositories. This repository is the mobile/backend repository. Training notebooks, datasets, Gemini tuning, and quantitative model evaluation should live in a separate `object-finder-models` repository.

Course completion and delivery status is tracked in [DELIVERABLES.md](DELIVERABLES.md).
The current documentation report draft is in [docs/final-report-draft.md](docs/final-report-draft.md).
The current PDF export is [CS663_Project2_Documentation_Report.pdf](output/pdf/CS663_Project2_Documentation_Report.pdf).

