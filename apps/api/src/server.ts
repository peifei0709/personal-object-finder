import { createApp } from "./app.js";
import { ObjectStore } from "./store.js";
import { HttpVisionAdapter, NotConnectedVisionAdapter } from "./vision.js";
import { GoogleGeminiGateway, UnconfiguredGeminiGateway } from "./gemini.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
const databasePath = process.env.DATABASE_PATH ?? "data/objects.db";
const vision = process.env.VISION_SERVICE_URL
  ? new HttpVisionAdapter(process.env.VISION_SERVICE_URL)
  : new NotConnectedVisionAdapter();
const cloudProject = process.env.GOOGLE_CLOUD_PROJECT;
const tunedEndpoint = process.env.TUNED_ENDPOINT;
const gemini = cloudProject && tunedEndpoint
  ? new GoogleGeminiGateway(
      cloudProject,
      process.env.VERTEX_LOCATION ?? "us",
      process.env.BASE_MODEL ?? "gemini-3.5-flash",
      tunedEndpoint,
    )
  : new UnconfiguredGeminiGateway();

createApp(new ObjectStore(databasePath), vision, gemini, true).listen(port, host, () => {
  console.log(`Object Finder API listening on http://${host}:${port}`);
  console.log(`Registered objects persist in ${databasePath}`);
});

