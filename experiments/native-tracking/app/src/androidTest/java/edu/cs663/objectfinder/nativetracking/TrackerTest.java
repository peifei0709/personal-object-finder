package edu.cs663.objectfinder.nativetracking;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.opencv.android.OpenCVLoader;
import org.opencv.core.*;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class TrackerTest {
    @Test public void reacquiresMovedTargetAndRejectsBlankFrame() {
        assertTrue(OpenCVLoader.initLocal());
        Mat original=new Mat(480,640,CvType.CV_8UC1,new Scalar(127));
        Mat pattern=new Mat(120,80,CvType.CV_8UC1);Core.setRNGSeed(663);Core.randu(pattern,0,255);
        Rect seed=new Rect(120,140,80,120);Mat roi=new Mat(original,seed);pattern.copyTo(roi);roi.release();
        TemplateTracker tracker=new TemplateTracker();tracker.seed(original,seed);
        Mat current=new Mat(480,640,CvType.CV_8UC1,new Scalar(127));
        roi=new Mat(current,new Rect(180,160,80,120));pattern.copyTo(roi);roi.release();
        Rect acquired=tracker.update(current);assertNotNull(acquired);assertEquals(180,acquired.x,2);assertEquals(160,acquired.y,2);
        Mat moved=new Mat(480,640,CvType.CV_8UC1,new Scalar(127));roi=new Mat(moved,new Rect(186,164,80,120));pattern.copyTo(roi);roi.release();
        long start=System.nanoTime();Rect tracked=tracker.update(moved);assertNotNull(tracked);assertEquals(186,tracked.x,2);
        android.util.Log.i("TrackingLabTest","Synthetic update ms="+(System.nanoTime()-start)/1e6);
        Mat blank=new Mat(480,640,CvType.CV_8UC1,new Scalar(127));assertNull(tracker.update(blank));
        assertEquals(1,tracker.misses);
        assertNotNull("A single bad frame must allow recovery",tracker.update(moved));
        assertEquals(0,tracker.misses);
        for(int i=0;i<4;i++)assertNull(tracker.update(blank));
        assertEquals("Persistent loss must still reject the target",4,tracker.misses);
        tracker.close();original.release();current.release();moved.release();blank.release();pattern.release();
    }
}
