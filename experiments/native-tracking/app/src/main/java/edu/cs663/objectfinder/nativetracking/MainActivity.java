package edu.cs663.objectfinder.nativetracking;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.util.Log;
import android.util.Size;
import android.view.*;
import android.widget.*;
import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.camera.core.*;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import org.json.*;
import org.opencv.android.OpenCVLoader;
import org.opencv.core.Mat;
import org.opencv.core.Core;
import org.opencv.core.CvType;
import org.opencv.core.Rect;
import org.opencv.imgproc.Imgproc;
import org.opencv.imgcodecs.Imgcodecs;
import org.opencv.core.MatOfByte;
import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** SAM and DINOv2 locate the reference on the computer; frame tracking stays on device. */
public class MainActivity extends ComponentActivity {
    final String API="http://127.0.0.1:8098";
    String appApi, authToken, objectId, objectName;
    Bitmap savedSnapshot;
    String savedGuidance="";
    boolean speechReady=false;
    String pendingSpeech="";
    Button previous;
    TextView statusLabel, guidanceLabel;
    volatile boolean autoSearching=false, viewingSaved=false;
    volatile HttpURLConnection activeCall;
    int retryCount=0;
    long lastLossSpeech=0;
    double lastSpokenAreaRatio=1;
    final int BLUE=Color.rgb(23,78,166), INK=Color.rgb(18,33,58), MUTED=Color.rgb(70,86,111);
    final ArrayList<String> references=new ArrayList<>();
    ActivityResultLauncher<String> referencePicker;
    final ExecutorService analyzerExecutor=Executors.newSingleThreadExecutor();
    final ExecutorService network=Executors.newSingleThreadExecutor();
    final AtomicInteger generation=new AtomicInteger();
    final TemplateTracker tracker=new TemplateTracker();
    final Object frameLock=new Object();
    Mat latest;
    volatile String state="IDLE";
    volatile boolean requesting=false;
    PreviewView preview; Overlay overlay; TextView message;
    Button find;
    ProcessCameraProvider provider; ImageAnalysis analysis;
    TextToSpeech speech; long lastFrame=0,lastSpeech=0; String lastDirection="";

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        appApi=getIntent().getStringExtra("api");authToken=getIntent().getStringExtra("token");
        objectId=getIntent().getStringExtra("objectId");objectName=getIntent().getStringExtra("objectName");
        if(!OpenCVLoader.initLocal()){Toast.makeText(this,"OpenCV could not load",Toast.LENGTH_LONG).show();finish();return;}
        speech=new TextToSpeech(this,status->{if(status==TextToSpeech.SUCCESS){speech.setLanguage(Locale.US);speech.setSpeechRate(.9f);speechReady=true;if(!pendingSpeech.isEmpty()){String text=pendingSpeech;pendingSpeech="";speakNow(text,"ready");}}});
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.rgb(242,245,250));
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setPadding(dp(18),dp(12),dp(18),dp(14));root.setBackgroundColor(Color.rgb(242,245,250));
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        root.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(dp(18),dp(12)+insets.getSystemWindowInsetTop(),dp(18),dp(14)+insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
        TextView back=label("‹  Back to my objects",16,BLUE);back.setPadding(0,dp(6),0,dp(10));back.setMinHeight(dp(48));back.setOnClickListener(v->finish());root.addView(back);
        TextView heading=label(objectId==null?"Find your object":"Find "+objectName,26,INK);heading.setTypeface(null,Typeface.BOLD);root.addView(heading);
        TextView helper=label("Move the camera slowly. Tap any instruction to hear it again.",16,MUTED);helper.setPadding(0,dp(4),0,dp(12));helper.setOnClickListener(v->speakNow("Point the camera at the area you want to search. Tap Start looking. If the object is lost, I will scan again automatically.","help"));root.addView(helper);
        referencePicker=registerForActivityResult(new ActivityResultContracts.GetMultipleContents(),uris->{
            if(uris.isEmpty())return;
            stop();
            network.execute(()->{try{
                ArrayList<String> loaded=new ArrayList<>();
                for(android.net.Uri uri:uris){if(loaded.size()==5)break;
                    try(InputStream input=getContentResolver().openInputStream(uri)){
                        byte[] bytes=input.readAllBytes();String mime=getContentResolver().getType(uri);
                        loaded.add("data:"+(mime==null?"image/jpeg":mime)+";base64,"+android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP));
                    }
                }
                synchronized(references){references.clear();references.addAll(loaded);}
                final String text=loaded.size()+" reference photos ready. Point the camera and tap Start looking.";show(text);runOnUiThread(()->speakNow(text,"references"));
            }catch(Exception e){show("Could not load reference: "+e.getMessage());}});
        });
        Button upload=button("Choose reference photos (1–5)",false);root.addView(upload);upload.setOnClickListener(v->referencePicker.launch("image/*"));
        if(objectId!=null)upload.setVisibility(View.GONE);
        statusLabel=label("Ready to look",16,BLUE);statusLabel.setTypeface(null,Typeface.BOLD);root.addView(statusLabel);
        FrameLayout camera=new FrameLayout(this);preview=new PreviewView(this);preview.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);preview.setScaleType(PreviewView.ScaleType.FIT_CENTER);camera.addView(preview,new FrameLayout.LayoutParams(-1,-1));
        camera.setBackground(rounded(Color.rgb(17,24,39),14,0));camera.setClipToOutline(true);
        overlay=new Overlay();camera.addView(overlay,new FrameLayout.LayoutParams(-1,-1));LinearLayout.LayoutParams cameraParams=new LinearLayout.LayoutParams(-1,0,1);cameraParams.setMargins(0,dp(8),0,dp(12));root.addView(camera,cameraParams);
        LinearLayout info=new LinearLayout(this);info.setOrientation(LinearLayout.VERTICAL);info.setPadding(dp(14),dp(12),dp(14),dp(12));info.setBackground(rounded(Color.WHITE,18,0));
        message=label("Choose a reference photo, then tap Start looking.",17,INK);info.addView(message);
        message.setOnClickListener(v->speakNow(message.getText().toString(),"repeat-status"));
        if(objectId!=null)message.setText("Tap Start looking. If tracking is lost, scanning resumes automatically.");
        guidanceLabel=label("",17,MUTED);guidanceLabel.setPadding(0,dp(6),0,0);guidanceLabel.setVisibility(View.GONE);guidanceLabel.setOnClickListener(v->speakNow(savedGuidance,"repeat-location"));info.addView(guidanceLabel);root.addView(info);
        LinearLayout buttons=new LinearLayout(this);LinearLayout.LayoutParams buttonRow=new LinearLayout.LayoutParams(-1,-2);buttonRow.topMargin=dp(10);root.addView(buttons,buttonRow);
        find=button("Start looking",true);LinearLayout.LayoutParams half=new LinearLayout.LayoutParams(0,dp(56),1);half.rightMargin=dp(5);buttons.addView(find,half);find.setOnClickListener(v->{retryCount=0;autoSearching=true;speakNow("Looking for your object. Keep the camera steady.","search");locate();});
        Button stop=button("Pause search",false);LinearLayout.LayoutParams otherHalf=new LinearLayout.LayoutParams(0,dp(56),1);otherHalf.leftMargin=dp(5);buttons.addView(stop,otherHalf);stop.setOnClickListener(v->{stop();speakNow("Search paused. Tap Find again to continue.","paused");});
        previous=button("View last location",false);previous.setEnabled(false);previous.setAlpha(.5f);LinearLayout.LayoutParams previousParams=new LinearLayout.LayoutParams(-1,dp(56));previousParams.topMargin=dp(10);root.addView(previous,previousParams);previous.setOnClickListener(v->showPrevious());setContentView(root);
        if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)preview.post(this::camera);else requestPermissions(new String[]{Manifest.permission.CAMERA},3);
    }
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    TextView label(String text,int size,int color){TextView v=new TextView(this);v.setText(text);v.setTextSize(size);v.setTextColor(color);return v;}
    GradientDrawable rounded(int color,int radius,int border){GradientDrawable bg=new GradientDrawable();bg.setColor(color);bg.setCornerRadius(dp(radius));if(border!=0)bg.setStroke(dp(2),border);return bg;}
    Button button(String text,boolean primary){Button b=new Button(this);b.setText(text);b.setContentDescription(text);b.setAllCaps(false);b.setTextSize(17);b.setTypeface(null,Typeface.BOLD);b.setTextColor(primary?Color.WHITE:BLUE);b.setBackground(rounded(primary?BLUE:Color.WHITE,12,primary?0:BLUE));b.setMinHeight(dp(56));b.setPadding(dp(10),dp(6),dp(10),dp(6));return b;}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);if(request==3 && results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)preview.post(this::camera);}
    void camera(){
        var future=ProcessCameraProvider.getInstance(this);
        future.addListener(()->{try{
            provider=future.get();Preview p=new Preview.Builder().setTargetAspectRatio(AspectRatio.RATIO_4_3).build();p.setSurfaceProvider(preview.getSurfaceProvider());
            analysis=new ImageAnalysis.Builder().setTargetResolution(new Size(640,480)).setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888).setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
            analysis.setAnalyzer(analyzerExecutor,this::analyze);
            UseCaseGroup.Builder group=new UseCaseGroup.Builder().addUseCase(p).addUseCase(analysis);
            if(preview.getViewPort()!=null)group.setViewPort(preview.getViewPort());
            provider.bindToLifecycle(this,CameraSelector.DEFAULT_BACK_CAMERA,group.build());
        }catch(Exception e){show("Camera error: "+e.getMessage());}},ContextCompat.getMainExecutor(this));
    }
    JSONObject call(String route,JSONObject body)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL((objectId==null?API:appApi)+route).openConnection();c.setConnectTimeout(10000);c.setReadTimeout(120000);c.setRequestProperty("Content-Type","application/json");
        activeCall=c;
        if(objectId!=null)c.setRequestProperty("Authorization","Bearer "+authToken);
        try{if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);try(OutputStream os=c.getOutputStream()){os.write(body.toString().getBytes(StandardCharsets.UTF_8));}}
            int status=c.getResponseCode();try(InputStream input=status>=400?c.getErrorStream():c.getInputStream()){String text=new String(input.readAllBytes(),StandardCharsets.UTF_8);if(status>=400)throw new IOException("HTTP "+status);return new JSONObject(text);}
        }finally{c.disconnect();if(activeCall==c)activeCall=null;}
    }
    String encode(Mat rgba){Mat bgr=new Mat();Imgproc.cvtColor(rgba,bgr,Imgproc.COLOR_RGBA2BGR);MatOfByte bytes=new MatOfByte();Imgcodecs.imencode(".jpg",bgr,bytes);String uri="data:image/jpeg;base64,"+android.util.Base64.encodeToString(bytes.toArray(),android.util.Base64.NO_WRAP);bytes.release();bgr.release();return uri;}
    void locate(){
        if(requesting)return;
        final JSONArray refs;
        synchronized(references){if(objectId==null && references.isEmpty()){show("Choose reference photos first.");return;}refs=new JSONArray(references);}
        final Mat original;
        synchronized(frameLock){if(latest==null){show("Camera not ready");return;}original=latest.clone();}
        int run=generation.incrementAndGet();requesting=true;state="PROCESSING";overlay.clear();
        autoSearching=true;statusLabel.setText("Looking for your object");find.setText("Find again");
        show("Finding your object. Keep the camera steady.");
        network.execute(()->{try{
            String uri=encode(original);JSONObject body=new JSONObject().put("imageUri",uri);
            if(objectId==null)body.put("object",new JSONObject().put("referenceImageUris",refs));else body.put("objectId",objectId);
            JSONObject candidate=call(objectId==null?"/infer":"/search/frame",body);
            boolean reviewCandidate=objectId!=null && candidate.optString("status").equals("uncertain") && candidate.optDouble("confidence",0)>=.30;
            if((!candidate.optString("status").equals("matched") && !reviewCandidate) || !candidate.has("box"))throw new IOException("No reliable candidate. Try another angle.");
            JSONArray b=candidate.getJSONArray("box");
            String guidance="";
            if(objectId!=null){
                show("Checking the location...");
                JSONObject result=call("/search/guidance",body.put("box",b));
                if(!result.optString("verification").equals("match") || result.isNull("box_2d"))throw new IOException("Object not confirmed yet. Keep scanning slowly.");
                JSONArray n=result.getJSONArray("box_2d");
                b=new JSONArray().put(n.getDouble(1)*original.cols()/1000).put(n.getDouble(0)*original.rows()/1000).put(n.getDouble(3)*original.cols()/1000).put(n.getDouble(2)*original.rows()/1000);
                guidance=result.optString("guidance");
            }
            int x=Math.max(0,(int)b.getDouble(0)),y=Math.max(0,(int)b.getDouble(1));int X=Math.min(original.cols(),(int)b.getDouble(2)),Y=Math.min(original.rows(),(int)b.getDouble(3));
            if(X-x<12 || Y-y<12)throw new IOException("Target is too small to follow.");
            synchronized(tracker){if(run!=generation.get())return;Mat seed=new Mat();Imgproc.cvtColor(original,seed,Imgproc.COLOR_RGBA2GRAY);tracker.seed(seed,new Rect(x,y,X-x,Y-y));seed.release();state="ACQUIRING";lastSpokenAreaRatio=1;lastDirection="";retryCount=0;}
            if(!guidance.isEmpty()){
                Bitmap snapshot=Bitmap.createBitmap(original.cols(),original.rows(),Bitmap.Config.ARGB_8888);
                org.opencv.android.Utils.matToBitmap(original,snapshot);
                Canvas canvas=new Canvas(snapshot);Paint border=new Paint();border.setColor(Color.GREEN);border.setStyle(Paint.Style.STROKE);border.setStrokeWidth(5);canvas.drawRect(x,y,X,Y,border);
                final String text=guidance;
                runOnUiThread(()->{if(run!=generation.get())return;savedSnapshot=snapshot;savedGuidance=text;previous.setEnabled(true);previous.setAlpha(1);guidanceLabel.setText(text+"\nTap to hear the location again.");guidanceLabel.setVisibility(View.VISIBLE);if(!viewingSaved)speakNow(text,"location");});
            }
            show("Location found. Keep the camera steady while following starts.");
        }catch(Exception e){if(run==generation.get())handleLoss("Still looking. Move the camera slowly or try another angle.");}
        finally{original.release();if(run==generation.get())requesting=false;}});
    }
    void analyze(ImageProxy image){
        long now=SystemClock.elapsedRealtime();if(now-lastFrame<125){image.close();return;}lastFrame=now;
        Mat full=null,gray=null,rgba=null;long start=SystemClock.elapsedRealtime();
        try{
            ImageProxy.PlaneProxy plane=image.getPlanes()[0];ByteBuffer buffer=plane.getBuffer();int stride=plane.getRowStride();byte[] row=new byte[image.getWidth()*4];
            full=new Mat(image.getHeight(),image.getWidth(),CvType.CV_8UC4);
            for(int y=0;y<image.getHeight();y++){buffer.position(y*stride);buffer.get(row,0,row.length);full.put(y,0,row);}
            android.graphics.Rect c=image.getCropRect();Mat crop=new Mat(full,new Rect(c.left,c.top,c.width(),c.height()));rgba=crop.clone();crop.release();
            int rotation=image.getImageInfo().getRotationDegrees();if(rotation==90)Core.rotate(rgba,rgba,Core.ROTATE_90_CLOCKWISE);else if(rotation==180)Core.rotate(rgba,rgba,Core.ROTATE_180);else if(rotation==270)Core.rotate(rgba,rgba,Core.ROTATE_90_COUNTERCLOCKWISE);
            gray=new Mat();Imgproc.cvtColor(rgba,gray,Imgproc.COLOR_RGBA2GRAY);
            synchronized(frameLock){if(latest!=null)latest.release();latest=rgba.clone();}
            if(state.equals("TRACKING") || state.equals("ACQUIRING")){
                synchronized(tracker){
                    Rect box=tracker.update(gray);
                    if(box==null && tracker.misses<4){
                        show("Hold steady · recovering target...");
                    }
                    else if(box==null){handleLoss("I lost sight of the object. I am looking again. Move the camera slowly.");}
                    else{
                        state="TRACKING";int w=gray.cols(),h=gray.rows();RectF normalized=new RectF(box.x/(float)w,box.y/(float)h,(box.x+box.width)/(float)w,(box.y+box.height)/(float)h);
                        double ratio=tracker.smoothedArea/tracker.initialArea;String direction=(box.x+box.width*.5)/w<.35?"left":(box.x+box.width*.5)/w>.65?"right":"center";
                        long ms=SystemClock.elapsedRealtime()-start;
                        String text=direction.equals("center")?"Object ahead. Keep moving the camera slowly.":"Object toward the "+direction+" of your camera view.";
                        if(tracker.updates>=12 && ratio/lastSpokenAreaRatio>1.3)text+=" It appears closer.";
                        else if(tracker.updates>=12 && ratio/lastSpokenAreaRatio<.75)text+=" It appears farther away.";
                        final String displayText=text;final int trackRun=generation.get();
                        runOnUiThread(()->{if(trackRun!=generation.get() || !state.equals("TRACKING"))return;overlay.update(normalized,w,h);statusLabel.setText("Following your object");message.setText(displayText);});
                        // Size change is a relative visual cue, never a physical distance measurement.
                        if(!viewingSaved && now-lastSpeech>8000 && !speech.isSpeaking()){
                            if(tracker.updates>=12 && (ratio/lastSpokenAreaRatio>1.3 || ratio/lastSpokenAreaRatio<.75)){
                                String cue=ratio>lastSpokenAreaRatio?"The object looks larger. It may be closer.":"The object looks smaller. It may be farther away.";
                                lastSpokenAreaRatio=ratio;lastSpeech=now;say(cue);
                            }else if(!direction.equals(lastDirection)){
                                lastDirection=direction;lastSpeech=now;say(direction.equals("center")?"The object is ahead in your camera view.":"The object is toward the "+direction+" of your camera view.");
                            }
                        }
                        Log.d("TrackingLab","processingMs="+ms+", score="+tracker.score+", areaRatio="+ratio);
                    }
                }
            }
        }catch(Exception e){if(autoSearching)handleLoss("The camera could not follow the object. I am looking again.");}
        finally{if(gray!=null)gray.release();if(rgba!=null)rgba.release();if(full!=null)full.release();image.close();}
    }
    void show(String text){runOnUiThread(()->message.setText(text));}
    void speakNow(String text,String id){if(!speechReady){pendingSpeech=text;return;}lastSpeech=SystemClock.elapsedRealtime();Log.i("TrackingSpeech","speak="+id);speech.speak(text,TextToSpeech.QUEUE_FLUSH,null,id);}
    void handleLoss(String text){
        if(!autoSearching)return;
        state="LOST";overlayClear();final int run=generation.get();
        final long delay=Math.min(30000,2000L << Math.min(retryCount++,4));
        Log.i("TrackingLab","lost; retryMs="+delay);
        runOnUiThread(()->{
            if(run!=generation.get() || !autoSearching)return;
            statusLabel.setText("Looking again");message.setText(text);
            long now=SystemClock.elapsedRealtime();
            if(!viewingSaved && now-lastLossSpeech>20000){lastLossSpeech=now;speakNow(text,"lost");}
            preview.postDelayed(()->{if(run==generation.get() && autoSearching && state.equals("LOST") && !requesting)locate();},delay);
        });
    }
    void showPrevious(){
        if(savedSnapshot==null)return;
        LinearLayout content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(20,16,20,16);
        TextView text=new TextView(this);text.setText("Last confirmed location (saved photo)\n"+savedGuidance+"\nTap the photo to hear it again.");text.setTextSize(18);content.addView(text);
        ImageView photo=new ImageView(this);photo.setImageBitmap(savedSnapshot);photo.setAdjustViewBounds(true);photo.setContentDescription("Last confirmed object location. Tap to repeat directions.");content.addView(photo);
        final String snapshotText=savedGuidance;viewingSaved=true;
        photo.setOnClickListener(v->speakNow(snapshotText,"repeat-location"));
        ScrollView scroll=new ScrollView(this);scroll.addView(content);
        android.app.AlertDialog dialog=new android.app.AlertDialog.Builder(this).setTitle("Last location").setView(scroll).setPositiveButton("Back",null).create();dialog.setOnDismissListener(d->{viewingSaved=false;lastSpeech=SystemClock.elapsedRealtime();});dialog.show();
    }
    void say(String text){runOnUiThread(()->{if(state.equals("TRACKING"))speech.speak(text,TextToSpeech.QUEUE_FLUSH,null,"tracking");});}
    void overlayClear(){runOnUiThread(()->overlay.clear());}
    void stop(){autoSearching=false;generation.incrementAndGet();requesting=false;state="IDLE";HttpURLConnection c=activeCall;if(c!=null)c.disconnect();overlayClear();if(speech!=null)speech.stop();synchronized(tracker){tracker.close();}if(statusLabel!=null)statusLabel.setText("Search paused");show("Paused. Tap Find again to continue.");}
    @Override protected void onPause(){stop();super.onPause();}
    @Override protected void onDestroy(){if(analysis!=null)analysis.clearAnalyzer();if(provider!=null)provider.unbindAll();analyzerExecutor.shutdown();network.shutdown();synchronized(frameLock){if(latest!=null){latest.release();latest=null;}}speech.shutdown();super.onDestroy();}
    final class Overlay extends View {
        RectF target;int fw,fh;Paint paint=new Paint();
        Overlay(){super(MainActivity.this);paint.setColor(Color.GREEN);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(6);}
        void update(RectF b,int w,int h){target=b;fw=w;fh=h;invalidate();}
        void clear(){target=null;invalidate();}
        @Override protected void onDraw(Canvas canvas){super.onDraw(canvas);if(target==null)return;float scale=Math.min(getWidth()/(float)fw,getHeight()/(float)fh),w=fw*scale,h=fh*scale,dx=(getWidth()-w)/2,dy=(getHeight()-h)/2;canvas.drawRect(dx+target.left*w,dy+target.top*h,dx+target.right*w,dy+target.bottom*h,paint);}
    }
}
