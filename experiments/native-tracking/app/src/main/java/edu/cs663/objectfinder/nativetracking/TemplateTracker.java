package edu.cs663.objectfinder.nativetracking;

import org.opencv.core.*;
import org.opencv.imgproc.Imgproc;

/** Local appearance tracking with a short recovery window and cautious template updates. */
final class TemplateTracker implements AutoCloseable {
    Mat template;
    Rect box;
    double score, initialArea, smoothedArea;
    int updates, misses;
    boolean acquire = true;
    void seed(Mat original, Rect target) {
        close();
        template = new Mat(original, target).clone();
        box = target;
        initialArea = target.area(); smoothedArea = initialArea; updates = 0; misses = 0; acquire = true;
    }
    Rect update(Mat frame) {
        if (template == null) return null;
        int margin = misses > 0 ? 2 : 1;
        Rect search = acquire ? new Rect(0,0,frame.cols(),frame.rows()) :
            new Rect(Math.max(0,box.x-box.width*margin),Math.max(0,box.y-box.height*margin),0,0);
        if (!acquire) {
            search.width = Math.min(frame.cols(),box.x+box.width*(margin+1))-search.x;
            search.height = Math.min(frame.rows(),box.y+box.height*(margin+1))-search.y;
        }
        Mat roi = new Mat(frame, search);
        double best = -1; Rect winner = null;
        double scale = box.width / (double)template.cols();
        for (double factor : acquire ? new double[]{.65,.8,.9,1,1.1,1.2,1.4} : new double[]{.88,.94,.98,1,1.02,1.06,1.12}) {
            int w=(int)Math.round(template.cols()*scale*factor), h=(int)Math.round(template.rows()*scale*factor);
            if(w<12 || h<12 || w>=roi.cols() || h>=roi.rows()) continue;
            Mat resized=new Mat(), response=new Mat();
            Imgproc.resize(template,resized,new Size(w,h));
            Imgproc.matchTemplate(roi,resized,response,Imgproc.TM_CCOEFF_NORMED);
            Core.MinMaxLocResult m=Core.minMaxLoc(response);
            if(Double.isFinite(m.maxVal) && m.maxVal>best) {best=m.maxVal;winner=new Rect(search.x+(int)m.maxLoc.x,search.y+(int)m.maxLoc.y,w,h);}
            resized.release();response.release();
        }
        roi.release();score=best;
        if(best < (acquire ? .80 : .72) || winner==null) { misses++; return null; }
        // Update appearance only after a strong nearby match, avoiding weak-match drift.
        if(!acquire && misses==0 && best>=.88){
            Mat observed=new Mat(frame,winner), normalized=new Mat();
            Imgproc.resize(observed,normalized,template.size());
            Core.addWeighted(template,.94,normalized,.06,0,template);
            observed.release();normalized.release();
        }
        box=winner;acquire=false;misses=0;updates++;smoothedArea=.8*smoothedArea+.2*box.area();
        return box;
    }
    @Override public void close(){if(template!=null)template.release();template=null;box=null;}
}
