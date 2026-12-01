# Testing away from the computer

The yellow app uses an HTTPS tunnel to the computer API on port 3001. SAM and pretrained DINOv2 run on the computer GPU. Base Gemini, accounts, and saved references use Google Cloud. The independent APK needs no Metro or adb after installation.

Keep the computer powered, online, and awake. Leave vision port 8098, the API proxy on 3001, and the tunnel running. Locking the screen is fine. Sleep, shutdown, internet loss, or stopping the tunnel breaks remote search.

Cloudflare Quick Tunnel is temporary. Its hostname changes on restart, so the APK then needs a new API-origin build. Use a named tunnel for a stable long-term hostname. Account authentication protects object and inference requests. Do not share the testing URL publicly.

Before leaving, switch the tablet to a phone hotspot and test saved objects, one uploaded scene, and one camera search. Record the wait and failure cases. The successful API check alone does not verify that second network.

The temporary helper `scripts/keep-test-computer-awake.ps1` prevents automatic system sleep while running. The display may turn off. It does not change the permanent power plan.

Cloud Run GPU deployment was rejected because the project lacks L4 quota. No GPU service was started. The yellow APK is kept locally as Object-Finder-Yellow-Remote.apk; APK binaries are excluded from this source repository.
