import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import * as Speech from "expo-speech";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const API_URL = process.env.EXPO_PUBLIC_API_URL
  ?? "https://cs663-gemini-service-847271842583.us-central1.run.app";

type Tab = "search" | "register" | "compare";
type AuthMode = "login" | "register";
type SearchResult = { object: { id: string; name: string; description: string }; score: number };
type FrameResult = {
  status: "model_not_connected" | "no_candidate" | "uncertain" | "matched" | "vision_service_error";
  confidence?: number;
  box?: [number, number, number, number];
  message?: string;
  error?: string;
};

const FRAME_INTERVAL_MS = 1_000;
const MATCH_CONFIDENCE = 0.85;
const MIN_REFERENCE_IMAGES = 1;
const MAX_REFERENCE_IMAGES = 5;
const SESSION_KEY = "object-finder-session";

export default function App() {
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
  const [selectedObject, setSelectedObject] = useState<SearchResult["object"]>();
  const [status, setStatus] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [context, setContext] = useState("");
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [compareImage, setCompareImage] = useState<string>();
  const [comparePrompt, setComparePrompt] = useState("Where is the target object in this image?");
  const [baseAnswer, setBaseAnswer] = useState("");
  const [tunedAnswer, setTunedAnswer] = useState("");
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [frameCount, setFrameCount] = useState(0);
  const cameraRef = useRef<CameraView>(null);
  const frameInFlight = useRef(false);
  const recentEvidence = useRef<boolean[]>([]);
  const latestMatch = useRef<{ imageUri: string; box: [number, number, number, number] } | undefined>(undefined);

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

  function protectedHeaders() {
    return {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    };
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
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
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
  }

  async function capturePhoto(): Promise<string | undefined> {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Camera permission needed", "Camera access is required to register and find objects.");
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
      Alert.alert("Reference limit reached", `You can add up to ${MAX_REFERENCE_IMAGES} reference images.`);
      return;
    }
    const photo = await capturePhoto();
    if (photo) setReferenceImages((images) => [...images, photo].slice(0, MAX_REFERENCE_IMAGES));
  }

  async function uploadReferencePhoto() {
    if (referenceImages.length >= MAX_REFERENCE_IMAGES) {
      Alert.alert("Reference limit reached", `You can add up to ${MAX_REFERENCE_IMAGES} reference images.`);
      return;
    }
    const image = await chooseImageFile();
    if (image) setReferenceImages((images) => [...images, image].slice(0, MAX_REFERENCE_IMAGES));
  }

  function removeReferencePhoto(index: number) {
    setReferenceImages((images) => images.filter((_, imageIndex) => imageIndex !== index));
  }

  async function takeComparisonPhoto() {
    const photo = await capturePhoto();
    if (photo) {
      setCompareImage(photo);
      setBaseAnswer("");
      setTunedAnswer("");
    }
  }

  async function uploadComparisonPhoto() {
    const image = await chooseImageFile();
    if (image) {
      setCompareImage(image);
      setBaseAnswer("");
      setTunedAnswer("");
    }
  }

  async function compareGeminiModels() {
    if (!compareImage || !comparePrompt.trim()) {
      Alert.alert("Missing information", "Take one photo and enter a question first.");
      return;
    }
    const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(compareImage);
    if (!match) {
      Alert.alert("Photo unavailable", "Please retake the comparison photo.");
      return;
    }

    setBusy(true);
    setBaseAnswer("");
    setTunedAnswer("");
    const request = (path: string) => fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: comparePrompt.trim(), mimeType: match[1], imageBase64: match[2] }),
    }).then(async (response) => {
      const body = await response.json() as { text?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
      return body.text ?? "No answer returned.";
    });

    const [base, tuned] = await Promise.allSettled([
      request("/api/gemini"),
      request("/api/fine-tuned-gemini"),
    ]);
    setBaseAnswer(base.status === "fulfilled" ? base.value : `Error: ${base.reason}`);
    setTunedAnswer(tuned.status === "fulfilled" ? tuned.value : `Error: ${tuned.reason}`);
    setBusy(false);
  }

  async function registerObject() {
    if (!name.trim() || !description.trim() || referenceImages.length < MIN_REFERENCE_IMAGES) {
      Alert.alert(
        "Missing information",
        "Add a name, description, and one reference image. Extra angles are optional.",
      );
      return;
    }
    setBusy(true);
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
      if (!response.ok) throw new Error("Registration failed");
      setName(""); setDescription(""); setContext(""); setReferenceImages([]);
      Alert.alert("Registered", "The object is ready to be found using a natural-language description.");
    } catch (error) {
      Alert.alert("Cannot reach the server", String(error));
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
      Alert.alert("Cannot reach the server", String(error));
    } finally {
      setBusy(false);
    }
  }

  async function startCameraSearch() {
    if (!selectedObject) return;
    const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
    if (!permission.granted) {
      Alert.alert("Camera permission needed", "Camera access is required to find objects.");
      return;
    }
    recentEvidence.current = [];
    latestMatch.current = undefined;
    await Speech.stop();
    setFrameCount(0);
    setCameraReady(false);
    setScanMessage(`Scanning for ${selectedObject.name}. Move the camera slowly around the room.`);
    setScanning(true);
  }

  function stopCameraSearch() {
    setScanning(false);
    frameInFlight.current = false;
    if (!scanMessage.startsWith("Found")) setScanMessage("Scanning stopped.");
  }

  async function requestLocationGuidance(match: { imageUri: string; box: [number, number, number, number] }) {
    if (!selectedObject) return;
    try {
      const response = await fetch(`${API_URL}/search/guidance`, {
        method: "POST",
        headers: protectedHeaders(),
        body: JSON.stringify({ objectId: selectedObject.id, imageUri: match.imageUri, box: match.box }),
      });
      const body = await response.json() as { guidance?: string; error?: string };
      if (!response.ok || !body.guidance) throw new Error(body.error ?? "Guidance unavailable");
      const message = `Found ${selectedObject.name}. ${body.guidance}`;
      setScanMessage(message);
      Speech.speak(body.guidance, { rate: 0.9, language: "en-US" });
    } catch {
      const message = `Found ${selectedObject.name}, but detailed location guidance is unavailable.`;
      setScanMessage(message);
      Speech.speak(message, { rate: 0.9, language: "en-US" });
    }
  }

  useEffect(() => {
    if (!scanning || !cameraReady || !selectedObject) return;

    async function processFrame() {
      if (frameInFlight.current || !cameraRef.current || !selectedObject) return;
      frameInFlight.current = true;
      try {
        const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.35 });
        if (!photo?.base64) throw new Error("Camera did not return image data");
        const response = await fetch(`${API_URL}/search/frame`, {
          method: "POST",
          headers: protectedHeaders(),
          body: JSON.stringify({
            objectId: selectedObject.id,
            imageUri: `data:image/jpeg;base64,${photo.base64}`,
          }),
        });
        const body = await response.json() as FrameResult;
        if (body.status === "model_not_connected") {
          setScanMessage("Camera sampling works, but the vision model service is not connected yet.");
          setScanning(false);
          return;
        }
        if (!response.ok) throw new Error(body.error ?? "Frame processing failed");

        setFrameCount((count) => count + 1);
        const imageUri = `data:image/jpeg;base64,${photo.base64}`;
        const strongMatch = body.status === "matched" && (body.confidence ?? 0) >= MATCH_CONFIDENCE;
        if (strongMatch && body.box) latestMatch.current = { imageUri, box: body.box };
        recentEvidence.current = [...recentEvidence.current, strongMatch].slice(-5);
        const latestThree = recentEvidence.current.slice(-3);
        const confirmations = latestThree.filter(Boolean).length;

        if (latestThree.length === 3 && confirmations >= 2) {
          setScanMessage(`Found ${selectedObject.name}. Getting location guidance...`);
          setScanning(false);
          if (latestMatch.current) void requestLocationGuidance(latestMatch.current);
        } else if (body.status === "matched" || body.status === "uncertain") {
          setScanMessage("Possible match. Keep the camera steady while I confirm it.");
        } else {
          setScanMessage("Not found yet. Continue scanning slowly or move closer.");
        }
      } catch (error) {
        setScanMessage(`Scanning stopped: ${String(error)}`);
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
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={authPassword}
              onChangeText={setAuthPassword}
              secureTextEntry
              textContentType={authMode === "login" ? "password" : "newPassword"}
              accessibilityLabel="Password"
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
        <Text style={styles.subtitle}>Text input is primary. Voice input can be added as an accessibility option.</Text>
        <SecondaryButton label="Sign out" onPress={() => void logout()} disabled={busy} />

        <View style={styles.tabs}>
          <TabButton label="Find object" active={tab === "search"} onPress={() => setTab("search")} />
          <TabButton label="Register" active={tab === "register"} onPress={() => setTab("register")} />
          <TabButton label="Compare" active={tab === "compare"} onPress={() => setTab("compare")} />
        </View>

        {tab === "search" ? (
          <View style={styles.card}>
            <Text style={styles.label}>What are you looking for?</Text>
            <TextInput
              accessibilityLabel="Describe the object to find"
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
                onPress={() => setSelectedObject(result.object)}
                style={[styles.result, selectedObject?.id === result.object.id && styles.selectedResult]}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedObject?.id === result.object.id }}
              >
                <Text style={styles.resultTitle}>{result.object.name}</Text>
                <Text>{result.object.description}</Text>
              </Pressable>
            ))}
            {selectedObject && !scanning && (
              <PrimaryButton label={`Use camera to find ${selectedObject.name}`} onPress={startCameraSearch} disabled={busy} />
            )}
            {selectedObject && scanning && (
              <View style={styles.scanner}>
                <CameraView
                  ref={cameraRef}
                  style={styles.camera}
                  facing="back"
                  onCameraReady={() => setCameraReady(true)}
                />
                <PrimaryButton label="Stop scanning" onPress={stopCameraSearch} disabled={false} />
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
          </View>
        ) : tab === "register" ? (
          <View style={styles.card}>
            <Text style={styles.label}>Object name</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Bathroom shampoo" />
            <Text style={styles.label}>Description</Text>
            <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="Blue bottle used for washing hair" multiline />
            <Text style={styles.label}>Where or how is it used? (optional)</Text>
            <TextInput style={styles.input} value={context} onChangeText={setContext} placeholder="In the shower" />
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
        ) : (
          <View style={styles.card}>
            <Text style={styles.label}>Compare Base and Fine-tuned Gemini</Text>
            <Text style={styles.helper}>Use the same photo and question for both models.</Text>
            <PrimaryButton
              label={compareImage ? "Retake comparison photo" : "Take comparison photo"}
              onPress={takeComparisonPhoto}
              disabled={busy}
            />
            <SecondaryButton
              label={compareImage ? "Choose a different image" : "Upload from photo library"}
              onPress={uploadComparisonPhoto}
              disabled={busy}
            />
            {compareImage && <Image source={{ uri: compareImage }} style={styles.preview} accessibilityLabel="Comparison photo" />}
            <Text style={styles.label}>Question for both models</Text>
            <TextInput
              accessibilityLabel="Question for both Gemini models"
              style={styles.input}
              value={comparePrompt}
              onChangeText={setComparePrompt}
              multiline
            />
            <PrimaryButton label="Run both models" onPress={compareGeminiModels} disabled={busy || !compareImage} />
            {(baseAnswer || tunedAnswer) && (
              <View style={styles.comparison}>
                <View style={styles.answerCard}>
                  <Text style={styles.answerTitle}>Base Gemini</Text>
                  <Text style={styles.answerText}>{baseAnswer}</Text>
                </View>
                <View style={styles.answerCard}>
                  <Text style={styles.answerTitle}>Fine-tuned Gemini</Text>
                  <Text style={styles.answerText}>{tunedAnswer}</Text>
                </View>
              </View>
            )}
          </View>
        )}
        {busy && <ActivityIndicator size="large" accessibilityLabel="Processing" />}
      </ScrollView>
    </SafeAreaView>
  );
}

async function chooseImageFile(): Promise<string | undefined> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["image/jpeg", "image/png", "image/webp"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return undefined;

  const asset = result.assets[0];
  try {
    const base64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return `data:${asset.mimeType ?? "image/jpeg"};base64,${base64}`;
  } catch {
    Alert.alert("Image unavailable", "The selected image could not be opened. Please choose another image.");
    return undefined;
  }
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={[styles.tab, active && styles.activeTab]}><Text style={active && styles.activeTabText}>{label}</Text></Pressable>;
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}

function SecondaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.secondaryButton, disabled && styles.disabled]}><Text style={styles.secondaryButtonText}>{label}</Text></Pressable>;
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
  selectedResult: { borderColor: "#174ea6", backgroundColor: "#e9f1ff", borderWidth: 3 },
  resultTitle: { fontSize: 18, fontWeight: "700" },
  scanner: { gap: 12 },
  camera: { width: "100%", aspectRatio: 3 / 4, borderRadius: 14, overflow: "hidden" },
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

