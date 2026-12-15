import { transformAt } from "/Users/spro/Developer/personal/bench/lib/tools/video/reframe.ts";
import { NEUTRAL_TRANSFORM } from "/Users/spro/Developer/personal/bench/lib/tools/video/project.ts";
const out=[]; let fail=0; const A=(c,m)=>{out.push((c?"PASS":"FAIL")+" "+m); if(!c)fail++;};
const clip = { transform: { ...NEUTRAL_TRANSFORM, crop: { x:0,y:0,w:1,h:1 } }, reframe: { keys: [{ t:0, cx:0.2, cy:0.5, zoom:2 }] } };
// 1. source frame + window keys, no punch → whole picture (window ignored)
let t = transformAt(clip, 0, "source", 16/9, 1920, 1080, null);
A(t.crop.w===1 && t.crop.h===1 && t.crop.x===0, "source export: window keys do NOT crop (full picture)");
A(t === clip.transform, "source export returns the clip's own transform unchanged");
// 2. 9:16 frame + same keys → cropped (window applies)
t = transformAt(clip, 0, "9:16", 9/16, 1920, 1080, null);
A(t.crop.w < 0.9, "9:16 short: the window crops the picture (w<1)");
A(Math.abs(t.crop.x) > 1e-6 || t.crop.w < 1, "9:16 short: window offset/zoom applied");
// 3. source frame + a punch (timeline zoom) → still applies the push
t = transformAt(clip, 0, "source", 16/9, 1920, 1080, { zoom:2, cx:0.5, cy:0.5 });
A(Math.abs(t.crop.w - 0.5) < 1e-6, "source export: a punch (zoom 2) still narrows the picture to 0.5");
// 4. no keys, source, no punch → unchanged
const plain = { transform: { ...NEUTRAL_TRANSFORM, crop:{x:0,y:0,w:1,h:1} } };
t = transformAt(plain, 0, "source", 16/9, 1920, 1080, null);
A(t === plain.transform, "no keys, source, no push → clip transform unchanged");
console.log(out.join("\n")); console.log(fail?`\n${fail} FAILED`:"\nALL PASS"); process.exit(fail?1:0);
