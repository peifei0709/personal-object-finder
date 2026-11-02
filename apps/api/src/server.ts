import { createApp } from "./app.js";
import { ObjectStore } from "./store.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
const databasePath = process.env.DATABASE_PATH ?? "data/objects.db";

createApp(new ObjectStore(databasePath)).listen(port, host, () => {
  console.log(`Object Finder API listening on http://${host}:${port}`);
  console.log(`Registered objects persist in ${databasePath}`);
});

