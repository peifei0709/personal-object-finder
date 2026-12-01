import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import * as Speech from "expo-speech";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  NativeModules,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const API_URL: string = NativeModules.ObjectTracking?.apiUrl || process.env.EXPO_PUBLIC_API_URL
  || "http://127.0.0.1:3001";
const SAM_TRIAL = process.env.EXPO_PUBLIC_SAM_TRIAL !== "0";
if (__DEV__) console.info("Object Finder model route", NativeModules.ObjectTracking?.modelVariant || "tuned", API_URL);

type Tab = "search" | "register";
type AuthMode = "login" | "register";
type RegisteredObjectSummary = { id: string; name: string; description: string; referenceImageCount?: number };
type SearchResult = { object: RegisteredObjectSummary; score: number };
type FrameResult = {
  status: "model_not_connected" | "no_candidate" | "uncertain" | "matched" | "vision_service_error";
  confidence?: number;
  box?: [number, number, number, number];
  message?: string;
  error?: string;
};

const FRAME_INTERVAL_MS = 1_000;
const MATCH_CONFIDENCE = 0.85;
const IMMEDIATE_MATCH_CONFIDENCE = 0.93;
// A review candidate is not a confirmed match. Gemini must still verify it.
const REVIEW_CANDIDATE_FLOOR = 0.30;
const MIN_REFERENCE_IMAGES = 1;
const MAX_REFERENCE_IMAGES = 5;
const SESSION_KEY = "object-finder-session";
let lastSpokenText = "";
let lastSpokenAt = 0;
let speechGeneration = 0;
function announce(text: string, repeat = false) {
  if (!text.trim() || (!repeat && text === lastSpokenText && Date.now() - lastSpokenAt < 2500)) return;
  lastSpokenText = text; lastSpokenAt = Date.now();
  const generation = ++speechGeneration;
  void Speech.stop().then(() => { if (generation === speechGeneration) Speech.speak(text, { rate: 0.9, language: "en-US", onStart: () => console.info("Voice playback started"), onError: () => console.warn("Voice playback failed") }); });
}
function spokenAlert(title: string, message?: string, buttons?: Parameters<typeof Alert.alert>[2]) {
  announce(`${title}. ${message ?? ""}`);
  Alert.alert(title, message, buttons);
}

export default function App({ trackingEnabled = false }: { trackingEnabled?: boolean } = {}) {
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authLoading, setAuthLoading] = useState(true);
  const [authToken, setAuthToken] = useState<string>();
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [tab, setTab] = useState<Tab>("search");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [registeredObjects, setRegisteredObjects] = useState<RegisteredObjectSummary[]>([]);
  const [selectedObject, setSelectedObject] = useState<RegisteredObjectSummary>();
  const [status, setStatus] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [context, setContext] = useState("");
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [trackingId, setTrackingId] = useState<string>();
  const trackingWanted = useRef(false);
  const trackingGeneration = useRef(0);
  const trackingSpeechAt = useRef(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [frameCount, setFrameCount] = useState(0);
  const [visionState, setVisionState] = useState<"idle" | "warming" | "ready" | "error">("idle");
  const cameraRef = useRef<CameraView>(null);
  const frameInFlight = useRef(false);
  const captureAttempts = useRef(0);
  const recentEvidence = useRef<boolean[]>([]);
  const latestMatch = useRef<{ imageUri: string; box: [number, number, number, number]; width: number; height: number } | undefined>(undefined);
  const [foundResult, setFoundResult] = useState<{ imageUri: string; box: [number, number, number, number]; width: number; height: number }>();

  useEffect(() => { if (scanMessage && !scanMessage.includes("Scanning stopped")) announce(scanMessage); }, [scanMessage]);
  useEffect(() => { if (authError) announce(authError); }, [authError]);
  useEffect(() => { if (!authLoading) announce(authToken ? (tab === "register" ? "Register an object. Enter a name and add one to five reference photos. Description is optional." : "Find object. Choose a saved item by its photo or describe what you need.") : "Personal Object Finder. Sign in or create an account."); }, [authToken, authLoading, tab]);
  useEffect(() => { if (status) announce(status === "not_found" ? "No registered object matches that description." : results.length ? `${results.length} saved objects found. ${results.map(r => r.object.name).join(", ")}. Choose the one you want.` : "No matching saved objects."); }, [status, results]);

  function readCurrentScreen() {
    announce(tab === "register"
      ? `Register an object. Name: ${name || "not entered"}. Description ${description || "not entered, optional"}. ${referenceImages.length} reference photos added. You can take a photo, upload a photo, or register the object.`
      : `Find object. Saved items: ${registeredObjects.map(o => o.name).join(", ") || "none"}. ${selectedObject ? `${selectedObject.name} selected. Use the camera or upload a scene photo.` : "Choose an item to begin."} ${scanMessage}`, true);
  }

  useEffect(() => {
    async function restoreSession() {
      const token = await SecureStore.getItemAsync(SESSION_KEY);
      if (!token) {
        setAuthLoading(false);
        return;
      }
      try {
        const response = await fetch(`${API_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Session expired");
        setAuthToken(token);
      } catch {
        await SecureStore.deleteItemAsync(SESSION_KEY);
      } finally {
        setAuthLoading(false);
      }
    }
    void restoreSession();
  }, []);

  useEffect(() => {
    if (!authToken) {
      setVisionState("idle");
      return;
    }
    let cancelled = false;
    setVisionState("warming");
    fetch(`${API_URL}/vision/status`, { headers: { Authorization: `Bearer ${authToken}` } })
      .then(async (response) => {
        const body = await response.json() as { status?: string };
        if (!cancelled) setVisionState(response.ok && body.status === "ok" ? "ready" : "error");
      })
      .catch(() => { if (!cancelled) setVisionState("error"); });
    return () => { cancelled = true; };
  }, [authToken]);

  function protectedHeaders() {
    return {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    };
  }

  async function loadRegisteredObjects() {
    if (!authToken) return;
    try {
      const response = await fetch(`${API_URL}/objects`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const body = await response.json() as { objects?: RegisteredObjectSummary[] };
      if (response.ok) setRegisteredObjects(body.objects ?? []);
    } catch {
      // Search remains available if the library refresh temporarily fails.
    }
  }

  useEffect(() => {
    if (authToken) void loadRegisteredObjects();
    else setRegisteredObjects([]);
  }, [authToken]);

  function selectObject(object: RegisteredObjectSummary) {
    stopCameraSearch();
    setSelectedObject(object);
    setFoundResult(undefined);
    setScanMessage("");
    announce(`${object.name} selected. Use the camera or upload a scene photo.`);
  }

  function confirmDeleteObject(object: RegisteredObjectSummary) {
    spokenAlert(`Delete ${object.name}?`, "This removes the saved object and its reference photos from your account.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void deleteRegisteredObject(object) },
    ]);
  }

  async function deleteRegisteredObject(object: RegisteredObjectSummary) {
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/objects/${object.id}`, { method: "DELETE", headers: protectedHeaders() });
      if (!response.ok && response.status !== 404) throw new Error("Delete failed");
      setRegisteredObjects(items => items.filter(item => item.id !== object.id));
      setResults(items => items.filter(item => item.object.id !== object.id));
      if (selectedObject?.id === object.id) {
        stopCameraSearch(); setSelectedObject(undefined); setFoundResult(undefined); setScanMessage("");
      }
      announce(`${object.name} deleted.`);
    } catch {
      spokenAlert("Could not delete", "Please check your connection and try again.");
    } finally { setBusy(false); }
  }

  async function submitAuthentication() {
    if (authUsername.trim().length < 3 || authPassword.length < 8) {
      setAuthError("Username must have at least 3 characters and password at least 8 characters.");
      return;
    }
    setBusy(true);
    setAuthError("");
    try {
      const response = await fetch(`${API_URL}/auth/${authMode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: authUsername.trim(), password: authPassword }),
      });
      const body = await response.json() as { token?: string; error?: string };
      if (!response.ok || !body.token) throw new Error(body.error ?? "Authentication failed");
      await SecureStore.setItemAsync(SESSION_KEY, body.token);
      setAuthToken(body.token);
      setAuthPassword("");
      announce(authMode === "login" ? "Signed in successfully." : "Account created successfully.");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    stopCameraSearch();
    await Speech.stop();
    if (authToken) {
      await fetch(`${API_URL}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => undefined);
    }
    await SecureStore.deleteItemAsync(SESSION_KEY);
    setAuthToken(undefined);
    setAuthPassword("");
    announce("Signed out.");
  }

  async function capturePhoto(): Promise<string | undefined> {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      spokenAlert("Camera permission needed", "Camera access is required to register and find objects.");
      return undefined;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.5, base64: true });
    if (!result.canceled) {
      const asset = result.assets[0];
      return asset.base64 ? `data:${asset.mimeType ?? "image/jpeg"};base64,${asset.base64}` : asset.uri;
    }
    return undefined;
  }

  async function takeReferencePhoto() {
    if (referenceImages.length >= MAX_REFERENCE_IMAGES) {
      spokenAlert("Reference limit reached", `You can add up to ${MAX_REFERENCE_IMAGES} reference images.`);
      return;
    }
    const photo = await capturePhoto();
    if (photo) { setReferenceImages((images) => [...images, photo].slice(0, MAX_REFERENCE_IMAGES)); announce(`Reference photo added. ${referenceImages.length + 1} photos ready.`); }
  }

  async function uploadReferencePhoto() {
    if (referenceImages.length >= MAX_REFERENCE_IMAGES) {
      spokenAlert("Reference limit reached", `You can add up to ${MAX_REFERENCE_IMAGES} reference images.`);
      return;
    }
    const image = await chooseImageFile();
    if (image) { setReferenceImages((images) => [...images, image].slice(0, MAX_REFERENCE_IMAGES)); announce(`Reference photo added. ${referenceImages.length + 1} photos ready.`); }
  }

  function removeReferencePhoto(index: number) {
    setReferenceImages((images) => images.filter((_, imageIndex) => imageIndex !== index));
    announce(`Reference photo removed. ${referenceImages.length - 1} photos remaining.`);
  }

  async function registerObject() {
    if (!name.trim() || referenceImages.length < MIN_REFERENCE_IMAGES) {
      spokenAlert(
        "Missing information",
        "Add a name and one reference image. Description and extra angles are optional.",
      );
      return;
    }
    setBusy(true);
    announce("Saving your object.");
    try {
      const response = await fetch(`${API_URL}/objects`, {
        method: "POST",
        headers: protectedHeaders(),
        body: JSON.stringify({
          name,
          description,
          context,
          referenceImageUris: referenceImages,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `Registration failed (${response.status})`);
      }
      setName(""); setDescription(""); setContext(""); setReferenceImages([]);
      await loadRegisteredObjects();
      spokenAlert("Registered", "Your object is ready. Choose it in Find object to start looking.");
    } catch (error) {
      spokenAlert("Registration failed", error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function searchObjects() {
    if (!query.trim()) return;
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/objects/search`, {
        method: "POST",
        headers: protectedHeaders(),
        body: JSON.stringify({ query, limit: 3 }),
      });
      if (!response.ok) throw new Error("Search failed");
      const body = await response.json();
      setResults(body.results);
      setStatus(body.status);
      setSelectedObject(body.status === "selected" && body.results.length > 0 ? body.results[0].object : undefined);
    } catch (error) {
      spokenAlert("Cannot reach the server", "Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function startCameraSearch() {
    if (!selectedObject) return;
    if (Platform.OS === "android" && NativeModules.ObjectTracking) {
      try {
        await NativeModules.ObjectTracking.open(API_URL, authToken ?? "", selectedObject.id, selectedObject.name);
      } catch {
        spokenAlert("Camera unavailable", "Please try opening the camera again.");
      }
      return;
    }
    const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
    if (!permission.granted) {
      spokenAlert("Camera permission needed", "Camera access is required to find objects.");
      return;
    }
    recentEvidence.current = [];
    trackingWanted.current = trackingEnabled;
    trackingGeneration.current += 1;
    setTracking(trackingEnabled);
    setTrackingId(undefined);
    latestMatch.current = undefined;
    setFoundResult(undefined);
    await Speech.stop();
    setFrameCount(0);
    captureAttempts.current = 0;
    setCameraReady(false);
    setScanMessage(`Scanning for ${selectedObject.name}. Move the camera slowly around the room.`);
    setScanning(true);
  }

  async function uploadScenePhoto() {
    stopCameraSearch();
    if (!selectedObject) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.45,
      base64: true,
    });
    if (result.canceled) { announce("No scene photo selected."); return; }
    const asset = result.assets[0];
    if (!asset.base64) {
      spokenAlert("Image unavailable", "The selected image could not be opened. Please choose another image.");
      return;
    }
    setBusy(true);
    setFoundResult(undefined);
    setFrameCount(1);
    setScanMessage(`Looking for ${selectedObject.name}...`);
    try {
      const imageUri = `data:${asset.mimeType ?? "image/jpeg"};base64,${asset.base64}`;
      const response = await fetch(`${API_URL}/search/frame`, {
        method: "POST",
        headers: protectedHeaders(),
        body: JSON.stringify({
          objectId: selectedObject.id,
          imageUri,
        }),
      });
      const body = await response.json() as FrameResult;
      if (body.status === "vision_service_error" || body.status === "model_not_connected") {
        setScanMessage("Object search is unavailable. Please try again shortly.");
        return;
      }
      if (!response.ok) throw new Error(body.error ?? "Frame processing failed");
      const reviewCandidate = SAM_TRIAL && body.status === "uncertain" && (body.confidence ?? 0) >= REVIEW_CANDIDATE_FLOOR;
      if ((body.status !== "matched" && !reviewCandidate) || !body.box) {
        const reason = body.status === "uncertain"
          ? "I found a possible object, but could not confirm it is your item."
          : `I could not find ${selectedObject.name} in this photo.`;
        setScanMessage(`${reason} Try another photo or angle.`);
        return;
      }
      const match = { imageUri, box: body.box, width: asset.width, height: asset.height };
      latestMatch.current = match;
      setScanMessage(`Checking the location of ${selectedObject.name}...`);
      await requestLocationGuidance(match, false);
    } catch {
      setScanMessage("The uploaded photo could not be checked. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function stopCameraSearch() {
    trackingWanted.current = false;
    trackingGeneration.current += 1;
    setTracking(false);
    setTrackingId(undefined);
    setFoundResult(undefined);
    setScanning(false);
    frameInFlight.current = false;
    if (!scanMessage.startsWith("Found")) setScanMessage("Scanning stopped.");
  }

  async function locateWithGemini(imageUri: string): Promise<[number, number, number, number] | undefined> {
    if (!selectedObject) return undefined;
    const response = await fetch(`${API_URL}/search/locate`, {
      method: "POST",
      headers: protectedHeaders(),
      body: JSON.stringify({ objectId: selectedObject.id, imageUri }),
    });
    const body = await response.json() as {
      status?: "matched" | "no_candidate";
      box?: [number, number, number, number];
    };
    return response.ok && body.status === "matched" ? body.box : undefined;
  }

  async function requestLocationGuidance(
    match: { imageUri: string; box: [number, number, number, number]; width: number; height: number },
    allowCorrection = true,
  ) {
    if (!selectedObject) return;
    const guidanceGeneration = trackingGeneration.current;
    try {
      const response = await fetch(`${API_URL}/search/guidance`, {
        method: "POST",
        headers: protectedHeaders(),
        body: JSON.stringify({ objectId: selectedObject.id, imageUri: match.imageUri, box: match.box }),
      });
      const body = await response.json() as {
        guidance?: string;
        verification?: "match" | "mismatch" | "unverified";
        box_2d?: [number, number, number, number];
        error?: string;
      };
      if (guidanceGeneration !== trackingGeneration.current) return;
      if (!response.ok || !body.guidance) throw new Error(body.error ?? "Guidance unavailable");
      if (body.verification === "mismatch") {
        if (allowCorrection) {
          setScanMessage(`Confirming the exact location of ${selectedObject.name}...`);
          const correctedBox = await locateWithGemini(match.imageUri);
          if (correctedBox) {
            const corrected = { ...match, box: correctedBox };
            latestMatch.current = corrected;
            setScanMessage(`Found ${selectedObject.name}. Getting location guidance...`);
            await requestLocationGuidance(corrected, false);
            return;
          }
        }
        const retryMessage = `I could not confirm the exact ${selectedObject.name}. Move closer or try another angle.`;
        setTracking(false);
        setFoundResult(undefined);
        setScanMessage(retryMessage);
        return;
      }
      if (body.verification !== "match" || !body.box_2d) throw new Error("No verified final box");
      if (body.box_2d) {
        const [ymin, xmin, ymax, xmax] = body.box_2d;
        const finalMatch = {
          ...match,
          box: [
            Math.round(xmin * match.width / 1000),
            Math.round(ymin * match.height / 1000),
            Math.round(xmax * match.width / 1000),
            Math.round(ymax * match.height / 1000),
          ] as [number, number, number, number],
        };
        latestMatch.current = finalMatch;
        if (!trackingWanted.current) setFoundResult(finalMatch);
        if (trackingWanted.current) {
          const generation = trackingGeneration.current;
          setScanMessage("Finding the target in the current camera view. Keep the camera steady.");
          const current = await cameraRef.current?.takePictureAsync({ base64: true, quality: 0.35, shutterSound: false });
          if (!current?.base64) throw new Error("No current camera frame");
          const started = await fetch(`${API_URL}/track/start`, {
            method: "POST", headers: protectedHeaders(),
            body: JSON.stringify({ imageUri: finalMatch.imageUri, currentImageUri: `data:image/jpeg;base64,${current.base64}`, box: [finalMatch.box[0] / match.width, finalMatch.box[1] / match.height, finalMatch.box[2] / match.width, finalMatch.box[3] / match.height] }),
          });
          const session = await started.json() as { sessionId?: string; status?: string };
          if (!started.ok || !session.sessionId) throw new Error("Tracking unavailable");
          if (!trackingWanted.current || generation !== trackingGeneration.current) return;
          setTrackingId(session.sessionId);
        }
      }
      const message = `Found ${selectedObject.name}. ${body.guidance}`;
      setScanMessage(message);
    } catch {
      setFoundResult(undefined);
      setTracking(false);
      const message = `I could not confirm the location of ${selectedObject.name}. Please try another photo or angle.`;
      setScanMessage(message);
    }
  }

  async function requestGeminiFallback(
    imageUri: string,
    width: number,
    height: number,
  ): Promise<boolean> {
    if (!selectedObject) return false;
    setScanMessage(`Confirming the exact location of ${selectedObject.name}...`);
    try {
      const box = await locateWithGemini(imageUri);
      if (!box) return false;
      const match = { imageUri, box, width, height };
      latestMatch.current = match;
      setScanMessage(`Found ${selectedObject.name}. Getting location guidance...`);
      void requestLocationGuidance(match);
      return true;
    } catch {
      return false;
    }
  }

  useEffect(() => {
    if (!trackingId || !tracking || !cameraReady) return;
    let cancelled = false;
    let inFlight = false;
    async function updateTracking() {
      if (inFlight || !cameraRef.current) return;
      inFlight = true;
      try {
        const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.35, shutterSound: false });
        if (!photo?.base64) throw new Error("No tracking frame");
        const imageUri = `data:image/jpeg;base64,${photo.base64}`;
        const response = await fetch(`${API_URL}/track/update`, { method: "POST", headers: protectedHeaders(), body: JSON.stringify({ sessionId: trackingId, imageUri }), signal: AbortSignal.timeout(10000) });
        const result = await response.json() as { status?: string; box?: number[]; trend?: string };
        if (cancelled) return;
        if (!response.ok || result.status !== "tracking" || !result.box) throw new Error("Target lost");
        const [x, y, X, Y] = result.box;
        setFoundResult({ imageUri, width: photo.width, height: photo.height, box: [x * photo.width, y * photo.height, X * photo.width, Y * photo.height] });
        const message = result.trend === "possibly_closer" ? "The object may be closer to the camera." : result.trend === "possibly_farther" ? "The object may be farther from the camera." : "Following the object. Move the camera slowly.";
        setScanMessage(message);
        if (result.trend !== "steady" && Date.now() - trackingSpeechAt.current > 8000) {
          trackingSpeechAt.current = Date.now();
          announce(message);
        }
      } catch {
        if (cancelled) return;
        setFoundResult(undefined); setTracking(false); setTrackingId(undefined);
        trackingWanted.current = false;
        setScanMessage("Tracking lost. Please find the object again.");
      } finally { inFlight = false; }
    }
    const timer = setInterval(() => void updateTracking(), 1000);
    return () => { cancelled = true; clearInterval(timer); void fetch(`${API_URL}/track/stop`, { method: "POST", headers: protectedHeaders(), body: JSON.stringify({ sessionId: trackingId, imageUri: "" }) }).catch(() => undefined); };
  }, [trackingId, tracking, cameraReady]);

  useEffect(() => {
    if (!scanning || !cameraReady || !selectedObject) return;

    async function processFrame() {
      if (frameInFlight.current || !cameraRef.current || !selectedObject) return;
      if (captureAttempts.current >= 3) {
        setTracking(false);
        setScanMessage("No reliable match after three photos. Move closer or try another angle, then scan again.");
        setScanning(false);
        return;
      }
      frameInFlight.current = true;
      try {
        const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.35, shutterSound: false });
        if (!photo?.base64) throw new Error("Camera did not return image data");
        captureAttempts.current += 1;
        const imageUri = `data:image/jpeg;base64,${photo.base64}`;
        const visionRequest = fetch(`${API_URL}/search/frame`, {
          method: "POST",
          headers: protectedHeaders(),
          body: JSON.stringify({
            objectId: selectedObject.id,
            imageUri,
          }),
        });
        const geminiBox = SAM_TRIAL ? undefined : await locateWithGemini(imageUri).catch(() => undefined);
        if (geminiBox) {
          setFrameCount((count) => count + 1);
          const match = { imageUri, box: geminiBox, width: photo.width, height: photo.height };
          latestMatch.current = match;
          setScanning(false);
          setScanMessage(`Found ${selectedObject.name}. Getting location guidance...`);
          void visionRequest.catch(() => undefined);
          void requestLocationGuidance(match);
          return;
        }
        const response = await visionRequest;
        const body = await response.json() as FrameResult;
        if (body.status === "vision_service_error") {
          setTracking(false);
          setScanMessage("Vision models are starting. Wait a moment, then tap the camera button to try again.");
          setScanning(false);
          return;
        }
        if (body.status === "model_not_connected") {
          setTracking(false);
          setScanMessage("Camera sampling works, but the vision model service is not connected yet.");
          setScanning(false);
          return;
        }
        if (!response.ok) throw new Error(body.error ?? "Frame processing failed");

        setFrameCount((count) => count + 1);
        const strongMatch = body.status === "matched" && (body.confidence ?? 0) >= (SAM_TRIAL ? 0.30 : MATCH_CONFIDENCE);
        if (strongMatch && body.box) latestMatch.current = {
          imageUri,
          box: body.box,
          width: photo.width,
          height: photo.height,
        };
        recentEvidence.current = [...recentEvidence.current, strongMatch].slice(-5);
        const latestThree = recentEvidence.current.slice(-3);
        const confirmations = latestThree.filter(Boolean).length;
        const immediateMatch = strongMatch && (SAM_TRIAL || (body.confidence ?? 0) >= IMMEDIATE_MATCH_CONFIDENCE);

        if (immediateMatch || (latestThree.length === 3 && confirmations >= 2)) {
          setScanMessage(`Found ${selectedObject.name}. Getting location guidance...`);
          setScanning(false);
          if (latestMatch.current) {
            void requestLocationGuidance(latestMatch.current);
          }
        } else if (body.status === "matched" || body.status === "uncertain") {
          if (captureAttempts.current >= 3) {
            setScanning(false);
            const foundByFallback = await requestGeminiFallback(imageUri, photo.width, photo.height);
            if (!foundByFallback) {
              setTracking(false);
              setScanMessage("No reliable match after three photos. Move closer or try another angle, then scan again.");
            }
          } else {
            setScanMessage("Possible match. Keep the camera steady while I confirm it.");
          }
        } else {
          if (captureAttempts.current >= 3) {
            setScanning(false);
            const foundByFallback = await requestGeminiFallback(imageUri, photo.width, photo.height);
            if (!foundByFallback) {
              setTracking(false);
              setScanMessage("Not found after three photos. Move closer or try another angle, then scan again.");
            }
          } else {
            setScanMessage("Not found yet. Keep the camera steady for the next photo.");
          }
        }
      } catch (error) {
        setScanMessage(`Scanning stopped: ${String(error)}`);
        setTracking(false);
        setScanning(false);
      } finally {
        frameInFlight.current = false;
      }
    }

    void processFrame();
    const timer = setInterval(() => void processFrame(), FRAME_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [scanning, cameraReady, selectedObject]);

  if (authLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.centered]}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" accessibilityLabel="Restoring session" />
      </SafeAreaView>
    );
  }

  if (!authToken) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.authContainer} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Personal Object Finder</Text>
          <Text style={styles.subtitle}>
            {authMode === "login" ? "Sign in to find your registered objects." : "Create a simple project account."}
          </Text>
          <View style={styles.card}>
            <Text style={styles.label}>Username</Text>
            <TextInput
              style={styles.input}
              value={authUsername}
              onChangeText={setAuthUsername}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="username"
              accessibilityLabel="Username"
              onFocus={() => announce("Username field.")}
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={authPassword}
              onChangeText={setAuthPassword}
              secureTextEntry
              textContentType={authMode === "login" ? "password" : "newPassword"}
              accessibilityLabel="Password"
              onFocus={() => announce("Password field. Your password will not be read aloud.")}
              onSubmitEditing={() => void submitAuthentication()}
            />
            {authError ? <Text style={styles.error}>{authError}</Text> : null}
            <PrimaryButton
              label={authMode === "login" ? "Sign in" : "Create account"}
              onPress={() => void submitAuthentication()}
              disabled={busy}
            />
            <SecondaryButton
              label={authMode === "login" ? "Create a new account" : "Back to sign in"}
              onPress={() => {
                setAuthMode(authMode === "login" ? "register" : "login");
                setAuthError("");
              }}
              disabled={busy}
            />
            {busy && <ActivityIndicator size="large" accessibilityLabel="Signing in" />}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Personal Object Finder</Text>
        <Text style={styles.subtitle}>Choose a saved item or describe what you need. Controls and results are labeled for TalkBack.</Text>
        <SecondaryButton label="Sign out" onPress={() => void logout()} disabled={busy} />
        <SecondaryButton label="Read this screen aloud" onPress={readCurrentScreen} disabled={false} />

        <View style={styles.tabs}>
          <TabButton label="Find object" active={tab === "search"} onPress={() => setTab("search")} />
          <TabButton label="Register" active={tab === "register"} onPress={() => setTab("register")} />
        </View>

        {tab === "search" ? (
          <View style={styles.card}>
            <Text style={styles.label} accessibilityRole="header">My registered objects</Text>
            <Text style={styles.helper}>Choose an item below, or describe it in your own words.</Text>
            {registeredObjects.length === 0 ? (
              <Text style={styles.notice}>No objects are registered yet. Open the Register tab to add one.</Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator
                contentContainerStyle={styles.objectLibrary}
                accessibilityLabel="Registered object list"
              >
                {registeredObjects.map((object) => (
                  <Pressable
                    key={object.id}
                    onPress={() => selectObject(object)}
                    style={[styles.objectCard, selectedObject?.id === object.id && styles.selectedResult]}
                    accessibilityRole="button"
                    accessibilityLabel={`${object.name}. ${object.description}`}
                    accessibilityHint="Select this registered object to begin finding it"
                    accessibilityState={{ selected: selectedObject?.id === object.id }}
                  >
                    {(object.referenceImageCount ?? 0) > 0 && (
                      <Image
                        source={{
                          uri: `${API_URL}/objects/${object.id}/reference-images/0`,
                          headers: { Authorization: `Bearer ${authToken}` },
                        }}
                        style={styles.objectCardImage}
                        accessible={false}
                      />
                    )}
                    <Text style={styles.objectCardTitle}>{object.name}</Text>
                    <Text style={styles.objectCardDescription} numberOfLines={2}>{object.description}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {selectedObject && <SecondaryButton label={`Delete ${selectedObject.name}`} onPress={() => confirmDeleteObject(selectedObject)} disabled={busy} />}
            <Text style={styles.label} accessibilityRole="header">Or describe what you need</Text>
            <TextInput
              accessibilityLabel="Describe the object to find"
              onFocus={() => announce("Describe the object you want to find, or choose a saved photo above.")}
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Example: shampoo I use in the shower"
              multiline
            />
            <PrimaryButton label="Search registered objects" onPress={searchObjects} disabled={busy} />
            {status === "needs_clarification" && <Text style={styles.notice}>Several objects match. Select the intended one:</Text>}
            {status === "not_found" && <Text style={styles.notice}>No registered object matches that description.</Text>}
            {results.map((result) => (
              <Pressable
                key={result.object.id}
                onPress={() => selectObject(result.object)}
                style={[styles.result, selectedObject?.id === result.object.id && styles.selectedResult]}
                accessibilityRole="button"
                accessibilityLabel={`${result.object.name}. ${result.object.description}`}
                accessibilityHint="Select this search result to begin finding it"
                accessibilityState={{ selected: selectedObject?.id === result.object.id }}
              >
                <View style={styles.resultContent}>
                  {(result.object.referenceImageCount ?? 0) > 0 && (
                    <Image
                      source={{
                        uri: `${API_URL}/objects/${result.object.id}/reference-images/0`,
                        headers: { Authorization: `Bearer ${authToken}` },
                      }}
                      style={styles.resultImage}
                      accessibilityLabel={`Registered photo of ${result.object.name}`}
                    />
                  )}
                  <View style={styles.resultText}>
                    <Text style={styles.resultTitle}>{result.object.name}</Text>
                    <Text>{result.object.description}</Text>
                    <Text style={styles.helper}>Tap this photo to select this object.</Text>
                  </View>
                </View>
              </Pressable>
            ))}
            {selectedObject && !scanning && !tracking && (
              <View style={styles.searchActions}>
                <PrimaryButton
                  label={visionState === "warming" ? "Preparing vision models..." : `Use camera to find ${selectedObject.name}`}
                  onPress={startCameraSearch}
                  disabled={busy || visionState === "warming"}
                />
                <SecondaryButton
                  label="Upload a scene photo"
                  onPress={uploadScenePhoto}
                  disabled={busy}
                />
              </View>
            )}
            {selectedObject && (scanning || tracking) && (
              <View style={styles.scanner}>
                <CameraView
                  ref={cameraRef}
                  style={[styles.camera, trackingId && foundResult ? { aspectRatio: foundResult.width / foundResult.height } : undefined]}
                  facing="back"
                  onCameraReady={() => setCameraReady(true)}
                >
                  {trackingId && foundResult && <View pointerEvents="none" style={[styles.foundBox, { left: `${foundResult.box[0] / foundResult.width * 100}%`, top: `${foundResult.box[1] / foundResult.height * 100}%`, width: `${(foundResult.box[2] - foundResult.box[0]) / foundResult.width * 100}%`, height: `${(foundResult.box[3] - foundResult.box[1]) / foundResult.height * 100}%` }]} />}
                </CameraView>
                <PrimaryButton label={trackingId ? "Stop following" : "Stop scanning"} onPress={stopCameraSearch} disabled={false} />
              </View>
            )}
            {foundResult && !tracking && (
              <View style={[styles.foundImageWrap, { aspectRatio: foundResult.width / foundResult.height }]}>
                <Image source={{ uri: foundResult.imageUri }} style={styles.foundImage} accessibilityLabel="Detected object with red location box" />
                <View
                  pointerEvents="none"
                  style={[
                    styles.foundBox,
                    {
                      left: `${Math.max(0, foundResult.box[0] / foundResult.width * 100)}%`,
                      top: `${Math.max(0, foundResult.box[1] / foundResult.height * 100)}%`,
                      width: `${Math.max(1, (foundResult.box[2] - foundResult.box[0]) / foundResult.width * 100)}%`,
                      height: `${Math.max(1, (foundResult.box[3] - foundResult.box[1]) / foundResult.height * 100)}%`,
                    },
                  ]}
                />
              </View>
            )}
            {scanMessage && (
              <Text
                style={scanMessage.startsWith("Found") ? styles.success : styles.notice}
                accessibilityLiveRegion="assertive"
              >
                {scanMessage} {frameCount > 0 ? `Frames processed: ${frameCount}.` : ""}
              </Text>
            )}
            {scanMessage && <SecondaryButton label="Repeat the last message" onPress={() => announce(scanMessage, true)} disabled={false} />}
          </View>
        ) : tab === "register" ? (
          <View style={styles.card}>
            <Text style={styles.label}>Object name</Text>
            <TextInput accessibilityLabel="Object name" onFocus={() => announce("Object name. Required.")} style={styles.input} value={name} onChangeText={setName} placeholder="Bathroom shampoo" />
            <Text style={styles.label}>Description (optional)</Text>
            <TextInput accessibilityLabel="Description, optional" onFocus={() => announce("Description. Optional.")} style={styles.input} value={description} onChangeText={setDescription} placeholder="Blue bottle used for washing hair" multiline />
            <Text style={styles.label}>Where or how is it used? (optional)</Text>
            <TextInput accessibilityLabel="Where or how is it used, optional" onFocus={() => announce("Where or how is it used? Optional.")} style={styles.input} value={context} onChangeText={setContext} placeholder="In the shower" />
            <Text style={styles.helper}>
              One photo is enough. Extra angles are optional and may improve matching.
            </Text>
            <PrimaryButton
              label={`Take reference photo (${referenceImages.length}/${MAX_REFERENCE_IMAGES})`}
              onPress={takeReferencePhoto}
              disabled={busy || referenceImages.length >= MAX_REFERENCE_IMAGES}
            />
            <SecondaryButton
              label="Upload reference image"
              onPress={uploadReferencePhoto}
              disabled={busy || referenceImages.length >= MAX_REFERENCE_IMAGES}
            />
            {referenceImages.length > 0 && (
              <ScrollView horizontal contentContainerStyle={styles.referenceStrip}>
                {referenceImages.map((uri, index) => (
                  <View key={index} style={styles.referenceThumbWrap}>
                    <Image source={{ uri }} style={styles.referenceThumb} accessibilityLabel={`Reference view ${index + 1}`} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove reference view ${index + 1}`}
                      onPress={() => removeReferencePhoto(index)}
                      style={styles.removeReference}
                    >
                      <Text style={styles.removeReferenceText}>Remove</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
            <Text style={referenceImages.length >= MIN_REFERENCE_IMAGES ? styles.success : styles.notice}>
              {referenceImages.length >= MIN_REFERENCE_IMAGES
                ? `${referenceImages.length} reference photo${referenceImages.length === 1 ? "" : "s"} ready.`
                : `${MIN_REFERENCE_IMAGES - referenceImages.length} more reference view(s) required.`}
            </Text>
            <PrimaryButton
              label="Register object"
              onPress={registerObject}
              disabled={busy || referenceImages.length < MIN_REFERENCE_IMAGES}
            />
          </View>
        ) : null}
        {busy && <ActivityIndicator size="large" accessibilityLabel="Processing" />}
      </ScrollView>
    </SafeAreaView>
  );
}

async function chooseImageFile(): Promise<string | undefined> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    spokenAlert("Photo permission needed", "Photo access is required to upload a reference image.");
    return undefined;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    quality: 0.45,
    base64: true,
    allowsMultipleSelection: false,
  });
  if (result.canceled) return undefined;

  const asset = result.assets[0];
  if (asset.base64) return `data:${asset.mimeType ?? "image/jpeg"};base64,${asset.base64}`;
  spokenAlert("Image unavailable", "The selected image could not be compressed. Please choose another image.");
  return undefined;
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label} onPress={() => { announce(label); onPress(); }} style={[styles.tab, active && styles.activeTab]}><Text style={active && styles.activeTabText}>{label}</Text></Pressable>;
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => { announce(label); onPress(); }} style={[styles.button, disabled && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}

function SecondaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => { announce(label); onPress(); }} style={[styles.secondaryButton, disabled && styles.disabled]}><Text style={styles.secondaryButtonText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f4f7fb" },
  centered: { justifyContent: "center", alignItems: "center" },
  authContainer: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 18 },
  container: { padding: 24, gap: 18 },
  title: { fontSize: 30, fontWeight: "800", color: "#12213a" },
  subtitle: { fontSize: 17, lineHeight: 24, color: "#46566f" },
  helper: { fontSize: 16, lineHeight: 22, color: "#46566f" },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, padding: 16, borderRadius: 12, backgroundColor: "#dde5f0", alignItems: "center" },
  activeTab: { backgroundColor: "#174ea6" },
  activeTabText: { color: "white", fontWeight: "700" },
  card: { backgroundColor: "white", borderRadius: 18, padding: 20, gap: 12 },
  label: { fontSize: 18, fontWeight: "700", color: "#12213a" },
  input: { minHeight: 52, borderWidth: 2, borderColor: "#aab8cb", borderRadius: 12, padding: 12, fontSize: 17, textAlignVertical: "top" },
  button: { minHeight: 56, justifyContent: "center", alignItems: "center", borderRadius: 12, backgroundColor: "#174ea6", padding: 12 },
  buttonText: { color: "white", fontSize: 18, fontWeight: "700" },
  secondaryButton: { minHeight: 56, justifyContent: "center", alignItems: "center", borderRadius: 12, borderWidth: 2, borderColor: "#174ea6", backgroundColor: "white", padding: 12 },
  secondaryButtonText: { color: "#174ea6", fontSize: 18, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  notice: { fontSize: 17, color: "#7a3e00", lineHeight: 24 },
  error: { fontSize: 17, color: "#9b1c1c", lineHeight: 24 },
  success: { fontSize: 17, color: "#176b34" },
  result: { borderWidth: 2, borderColor: "#9cb5d8", borderRadius: 12, padding: 14, gap: 4 },
  resultContent: { flexDirection: "row", alignItems: "center", gap: 14 },
  resultImage: { width: 104, height: 104, borderRadius: 10, resizeMode: "cover", backgroundColor: "#e5e7eb" },
  resultText: { flex: 1, gap: 5 },
  selectedResult: { borderColor: "#174ea6", backgroundColor: "#e9f1ff", borderWidth: 3 },
  resultTitle: { fontSize: 18, fontWeight: "700" },
  objectLibrary: { gap: 12, paddingVertical: 4, paddingRight: 12 },
  objectCard: { width: 220, minHeight: 210, borderWidth: 2, borderColor: "#9cb5d8", borderRadius: 14, padding: 12, gap: 8, backgroundColor: "white" },
  objectCardImage: { width: "100%", height: 116, borderRadius: 10, resizeMode: "cover", backgroundColor: "#e5e7eb" },
  objectCardTitle: { fontSize: 20, fontWeight: "800", color: "#12213a" },
  objectCardDescription: { fontSize: 16, lineHeight: 21, color: "#46566f" },
  scanner: { gap: 12 },
  searchActions: { gap: 10 },
  camera: { width: "100%", aspectRatio: 3 / 4, borderRadius: 14, overflow: "hidden" },
  foundImageWrap: { width: "100%", position: "relative", overflow: "hidden", borderRadius: 14, backgroundColor: "#111" },
  foundImage: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, width: "100%", height: "100%", resizeMode: "stretch" },
  foundBox: { position: "absolute", borderWidth: 5, borderColor: "#ff2020", backgroundColor: "transparent" },
  preview: { width: "100%", aspectRatio: 4 / 3, borderRadius: 14, resizeMode: "cover" },
  referenceStrip: { gap: 10, paddingVertical: 4 },
  referenceThumbWrap: { width: 132, gap: 6 },
  referenceThumb: { width: 132, height: 104, borderRadius: 10, resizeMode: "cover" },
  removeReference: { minHeight: 38, justifyContent: "center", alignItems: "center", borderRadius: 9, backgroundColor: "#fbe9e7" },
  removeReferenceText: { color: "#9b1c1c", fontWeight: "700" },
  comparison: { gap: 12 },
  answerCard: { borderWidth: 2, borderColor: "#9cb5d8", borderRadius: 12, padding: 14, gap: 6 },
  answerTitle: { fontSize: 18, fontWeight: "800", color: "#174ea6" },
  answerText: { fontSize: 16, lineHeight: 23, color: "#12213a" },
});

