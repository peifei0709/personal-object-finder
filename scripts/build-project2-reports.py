"""Build the three course reports from Markdown and recorded experiment evidence."""
from pathlib import Path
import json,re,html,shutil,statistics,sys
from copy import deepcopy
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from PIL import Image as PILImage,ImageOps,ImageDraw
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,Table,TableStyle,Image,KeepTogether
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.shapes import Drawing,Rect,String,Line,Polygon

ROOT=Path(__file__).resolve().parents[1]
MODELS=ROOT.parent/'personal-object-finder-models'
SOURCE=ROOT/'docs/reports';ASSETS=SOURCE/'assets';ASSETS.mkdir(parents=True,exist_ok=True)
OUTPUT=ROOT/'output/pdf';OUTPUT.mkdir(parents=True,exist_ok=True)
if '--current' in sys.argv:
    OUTPUT=OUTPUT/'current';OUTPUT.mkdir(parents=True,exist_ok=True)

def composite(case,files,out):
    folder=MODELS/'results/drive-trained-comparison'/f'{case:02d}'
    sheet=PILImage.new('RGB',(320*len(files),450),'white');d=ImageDraw.Draw(sheet)
    for i,(file,label) in enumerate(files):
        d.text((i*320+10,8),label,fill='#12213a')
        im=ImageOps.exif_transpose(PILImage.open(folder/(file+'.jpg'))).convert('RGB');im.thumbnail((305,410))
        sheet.paste(im,(i*320+(320-im.width)//2,35+(410-im.height)//2))
    sheet.save(ASSETS/out,quality=92)

def assets():
    shutil.copyfile(MODELS/'results/dinov2_insdet_head_v1/curves.png',ASSETS/'dinov2-curves.png')
    base=json.loads((MODELS/'results/gemini_guidance_base_on_v2_test.guidance-v2.summary.json').read_text())
    tuned=json.loads((MODELS/'results/gemini_guidance_v2_tuned.guidance-v2.summary.json').read_text())
    keys=['scene_region_accuracy','relation_accuracy','reference_accuracy','detailed_guidance_accuracy'];labels=['Image region','Relation','Landmark','Detailed guidance']
    fig,ax=plt.subplots(figsize=(8,2.5));x=list(range(4))
    ax.bar([i-.18 for i in x],[100*base[k] for k in keys],width=.36,label='Base Gemini',color='#93b3dd')
    ax.bar([i+.18 for i in x],[100*tuned[k] for k in keys],width=.36,label='Fine-tuned v2',color='#174ea6')
    ax.set_xticks(x,labels);ax.set_ylabel('Accuracy (%)');ax.set_ylim(0,110);ax.legend(loc='upper right',fontsize=8);ax.spines[['top','right']].set_visible(False)
    fig.tight_layout();fig.savefig(ASSETS/'gemini-comparison.png',dpi=180);plt.close(fig)
    composite(1,[('reference','Reference'),('sam','SAM candidates'),('dinov2','Trained DINOv2'),('tuned','Tuned Gemini')],'candy-stages.jpg')
    if (ROOT/'tmp/new-camera.png').exists():
        im=PILImage.open(ROOT/'tmp/new-camera.png').convert('RGB');im.thumbnail((900,1400));im.save(ASSETS/'camera-updated.jpg',quality=88)

def drive_table():
    records=json.loads((MODELS/'results/drive-trained-comparison/summary.json').read_text())
    lines=['| Scene | Head score | Passes threshold | Base box valid | Tuned box valid |','| --- | --- | --- | --- | --- |']
    for r in records:
        v=r.get('vision',{});lines.append('| '+ ' | '.join([r['scene'],f"{v.get('confidence',0):.3f}",'Yes' if v.get('status')=='matched' else 'No','Yes' if r.get('base',{}).get('validBox') else 'No','Yes' if r.get('tuned',{}).get('validBox') else 'No'])+' |')
    for label in ['base','tuned']:
        seconds=[r[label]['seconds'] for r in records if 'seconds' in r.get(label,{})]
        lines.append('') if label=='base' else None
        lines.append(f"Mean {label} Gemini request time: {statistics.mean(seconds):.2f} seconds over {len(seconds)} calls. This excludes SAM/DINOv2, upload, and live tracking.")
    return '\n'.join(lines)

styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='BodyReport',fontName='Helvetica',fontSize=9.5,leading=13.5,spaceAfter=7,textColor=colors.HexColor('#12213a')))
styles.add(ParagraphStyle(name='CellReport',parent=styles['BodyReport'],fontSize=8.1,leading=10.7,spaceAfter=0,wordWrap='CJK'))
styles.add(ParagraphStyle(name='CaptionReport',parent=styles['BodyReport'],fontSize=8.2,leading=11,textColor=colors.HexColor('#46566f')))
styles['Title'].fontName='Helvetica-Bold';styles['Title'].fontSize=23;styles['Title'].leading=28;styles['Title'].textColor=colors.HexColor('#174ea6');styles['Title'].alignment=TA_LEFT
styles['Heading2'].fontName='Helvetica-Bold';styles['Heading2'].fontSize=13;styles['Heading2'].leading=17;styles['Heading2'].textColor=colors.HexColor('#174ea6');styles['Heading2'].spaceBefore=12;styles['Heading2'].spaceAfter=6
styles['Heading2'].keepWithNext=True

def rich(text):
    text=html.escape(text)
    text=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',text)
    text=re.sub(r'`(.+?)`',r'<font face="Courier">\1</font>',text)
    text=re.sub(r'(https?://[^\s<]+)',lambda m:'<link href="'+m[0]+'" color="#174ea6">'+m[0]+'</link>',text)
    return text

def footer(canvas,doc):
    canvas.saveState();w,h=A4;canvas.setStrokeColor(colors.HexColor('#dbe4f1'));canvas.line(42,35,w-42,35);canvas.setFont('Helvetica',8);canvas.setFillColor(colors.HexColor('#46566f'));canvas.drawString(42,22,'CS 663 | Personal Object Finder | Group 6');canvas.drawRightString(w-42,22,str(doc.page));canvas.restoreState()

def build(source,name):
    report_styles={key:deepcopy(value) for key,value in styles.byName.items()}
    if source.name=='05-system-documentation.md':
        report_styles['BodyReport'].spaceAfter=5
        report_styles['BodyReport'].leading=12.5
        report_styles['Heading2'].spaceBefore=10
    text=source.read_text(encoding='utf8').replace('<!-- DRIVE_TABLE -->',drive_table())
    story=[];lines=text.splitlines();i=0
    while i<len(lines):
        line=lines[i].strip();i+=1
        if not line:continue
        if line=='<!-- SYSTEM_FLOW -->':
            diagram=Drawing(511,90)
            labels=['Camera + refs','SAM','DINOv2 head','Tuned Gemini','Box + speech']
            for j,label in enumerate(labels):
                x=j*104
                diagram.add(Rect(x,38,95,35,fillColor=colors.HexColor('#e9f1ff'),strokeColor=colors.HexColor('#9cb5d8')))
                diagram.add(String(x+47.5,52,label,textAnchor='middle',fontName='Helvetica',fontSize=9,fillColor=colors.HexColor('#12213a')))
                if j<4:
                    diagram.add(Line(x+95,55,x+103,55,strokeColor=colors.HexColor('#174ea6')))
                    diagram.add(Polygon([x+103,55,x+99,58,x+99,52],fillColor=colors.HexColor('#174ea6'),strokeColor=None))
            diagram.add(String(255,14,'Confirmed target > local tracking > loss > rescan',textAnchor='middle',fontName='Helvetica',fontSize=9))
            story.append(diagram);continue
        if line.startswith('# '):story.extend([Paragraph(rich(line[2:]),report_styles['Title']),Spacer(1,8)]);continue
        if line.startswith('## '):story.append(Paragraph(rich(line[3:]),report_styles['Heading2']));continue
        if line.startswith('|'):
            raw=[line]
            while i<len(lines) and lines[i].strip().startswith('|'):raw.append(lines[i].strip());i+=1
            rows=[[c.strip() for c in x.strip('|').split('|')] for x in raw if not re.match(r'^\|\s*[-: ]+\|',x)]
            data=[[Paragraph(rich(c),report_styles['CellReport']) for c in row] for row in rows]
            n=len(rows[0]);widths=([125,145,241] if n==3 else [145]+[(511-145)/(n-1)]*(n-1))
            if n==2:widths=[220,291]
            table=Table(data,colWidths=widths,repeatRows=1,hAlign='LEFT')
            padding=5 if source.name=='05-system-documentation.md' else (6 if source.name=='04-model-results.md' else 7)
            table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#e9f1ff')),('VALIGN',(0,0),(-1,-1),'TOP'),('LINEBELOW',(0,0),(-1,0),.7,colors.HexColor('#9cb5d8')),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#f6f8fb')]),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]))
            table.setStyle(TableStyle([('TOPPADDING',(0,0),(-1,-1),padding),('BOTTOMPADDING',(0,0),(-1,-1),padding)]))
            story.extend([table,Spacer(1,9)]);continue
        image=re.match(r'!\[(.*?)\]\((.*?)\)',line)
        if image:
            path=source.parent/image[2];im=PILImage.open(path);w,h=im.size;limit=160 if 'camera' in path.name else 220;scale=min(511/w,limit/h)
            story.append(KeepTogether([Image(str(path),width=w*scale,height=h*scale),Spacer(1,4),Paragraph(rich(image[1]),report_styles['CaptionReport']),Spacer(1,6)]));continue
        if line.startswith('- '):story.append(Paragraph('• '+rich(line[2:]),report_styles['BodyReport']));continue
        story.append(Paragraph(rich(line),report_styles['BodyReport']))
    SimpleDocTemplate(str(OUTPUT/name),pagesize=A4,rightMargin=42,leftMargin=42,topMargin=40,bottomMargin=48,title=lines[0].lstrip('# '),author='Group 6').build(story,onFirstPage=footer,onLaterPages=footer)

if __name__=='__main__':
    assets()
    for source,name in [('03-data-documentation.md','03_Data_Documentation.pdf'),('04-model-results.md','04_Model_Results.pdf'),('05-system-documentation.md','05_System_Documentation.pdf')]:
        if '--short' in sys.argv:name=name.replace('.pdf','_Short.pdf')
        if '--visual' in sys.argv:name=name.replace('.pdf','_Visual.pdf')
        if '--final' in sys.argv:name=name.replace('.pdf','_Final.pdf')
        build(SOURCE/source,name);print(OUTPUT/name)
