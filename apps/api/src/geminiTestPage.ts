export const geminiTestPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Gemini Model Comparison</title>
  <style>
    body{font-family:system-ui,sans-serif;background:#f4f7fb;color:#14213d;margin:0;padding:32px}
    main{max-width:900px;margin:auto;background:white;padding:28px;border-radius:18px;box-shadow:0 8px 30px #173b6b1a}
    h1{margin-top:0} label{display:block;font-weight:650;margin-top:18px}
    input,textarea,button{font:inherit} input,textarea{width:100%;box-sizing:border-box;padding:12px;margin-top:7px;border:1px solid #b8c5d8;border-radius:10px}
    button{margin-top:18px;padding:12px 18px;border:0;border-radius:10px;background:#2058b0;color:white;font-weight:700;cursor:pointer}
    button:disabled{opacity:.55}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:24px}
    article{background:#f4f7fb;border-radius:12px;padding:16px;min-height:120px}pre{white-space:pre-wrap;font-family:inherit}
    @media(max-width:650px){.grid{grid-template-columns:1fr}body{padding:14px}}
  </style>
</head>
<body><main>
  <h1>Base vs Fine-Tuned Gemini</h1>
  <p>Choose the same marked image and prompt for a fair comparison.</p>
  <label>Image<input id="image" type="file" accept="image/jpeg,image/png,image/webp"></label>
  <label>Prompt<textarea id="prompt" rows="3">Where is the marked target?</textarea></label>
  <button id="compare">Compare models</button>
  <div class="grid">
    <article><h2>Base Gemini</h2><pre id="base">Waiting for a test.</pre></article>
    <article><h2>Fine-tuned Gemini</h2><pre id="tuned">Waiting for a test.</pre></article>
  </div>
  <script>
    const button=document.querySelector('#compare');
    const image=document.querySelector('#image');
    const prompt=document.querySelector('#prompt');
    const readBase64=file=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file)});
    button.onclick=async()=>{
      const file=image.files[0]; if(!file){alert('Choose an image first.');return}
      button.disabled=true; document.querySelector('#base').textContent='Running...';document.querySelector('#tuned').textContent='Running...';
      try{
        const payload={prompt:prompt.value,imageBase64:await readBase64(file),mimeType:file.type};
        const call=async path=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const j=await r.json();if(!r.ok)throw new Error(j.error||'Request failed');return j.text};
        const [base,tuned]=await Promise.all([call('/api/gemini'),call('/api/fine-tuned-gemini')]);
        document.querySelector('#base').textContent=base;document.querySelector('#tuned').textContent=tuned;
      }catch(error){document.querySelector('#base').textContent=String(error);document.querySelector('#tuned').textContent=String(error)}finally{button.disabled=false}
    };
  </script>
</main></body></html>`;
