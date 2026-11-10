import { createApp } from "./app.js";
import { ObjectStore } from "./store.js";
import { HttpVisionAdapter, NotConnectedVisionAdapter } from "./vision.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
const databasePath = process.env.DATABASE_PATH ?? "data/objects.db";
const vision = process.env.VISION_SERVICE_URL
  ? new HttpVisionAdapter(process.env.VISION_SERVICE_URL)
  : new NotConnectedVisionAdapter();

createApp(new ObjectStore(databasePath), vision).listen(port, host, () => {
  console.log(`Object Finder API listening on http://${host}:${port}`);
  console.log(`Registered objects persist in ${databasePath}`);
});

