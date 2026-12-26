#!/usr/bin/env python3
"""BEGAVO multi-shot Wan2.1 engine; loopback or authenticated private-server mode."""
from __future__ import annotations
import importlib.util, json, os, re, secrets, shutil, subprocess, sys, tempfile, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT=Path(__file__).resolve().parent
OUTPUT_DIR=ROOT/"outputs"
JOB_STATE_FILE=ROOT/"job-state.json"
HOST=os.environ.get("BEGAVO_BIND_HOST","127.0.0.1").strip() or "127.0.0.1"
PORT=int(os.environ.get("BEGAVO_PORT","8765"))
REMOTE_BIND=HOST not in {"127.0.0.1","localhost","::1"}
MAX_BODY,MAX_PROMPT,MAX_SHOTS=64*1024,1600,24
JOB_TIMEOUT_SECONDS=3600
ALLOWED_ORIGINS={
 "https://begavo.se","https://www.begavo.se",
 "https://begavo-neural-director-preview.fredrik-kommunikation.workers.dev",
 "http://localhost:8000","http://127.0.0.1:8000"
}
UNSAFE_PROMPT=re.compile(r"\b(porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit|naken|nakenhet|nude|nudity|erotisk|erotik|sexscen|sexuell handling|blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch)\b",re.I)
JOBS={}
JOBS_LOCK=threading.Lock()

def persist_jobs_locked():
 """Atomically persist minimal job metadata across server restarts."""
 allowed={"jobId","ownerId","status","progress","createdAt","finishedAt","model","totalShots","currentShot","detail","error","videoPath"}
 snapshot={job_id:{key:value for key,value in job.items() if key in allowed} for job_id,job in list(JOBS.items())[-100:]}
 temp=JOB_STATE_FILE.with_suffix(".tmp")
 try:
  temp.write_text(json.dumps(snapshot,ensure_ascii=False),encoding="utf-8")
  os.replace(temp,JOB_STATE_FILE)
 except OSError:
  temp.unlink(missing_ok=True)
  raise

def restore_jobs():
 """Restore completed jobs and fail closed for interrupted work."""
 if not JOB_STATE_FILE.is_file(): return
 try:
  stored=json.loads(JOB_STATE_FILE.read_text(encoding="utf-8"))
  if not isinstance(stored,dict): return
  for job_id,job in list(stored.items())[-100:]:
   if not isinstance(job_id,str) or not re.fullmatch(r"[a-f0-9-]{36}",job_id) or not isinstance(job,dict): continue
   status=job.get("status")
   if status in {"queued","generating","moderating"}:
    job.update(status="failed",progress=0,error="Servern startades om medan jobbet pågick. Starta en ny generering.",finishedAt=time.time())
    job.pop("videoPath",None)
   elif status=="complete":
    video=Path(str(job.get("videoPath",""))).resolve()
    if video.parent!=OUTPUT_DIR.resolve() or not video.is_file():
     job.update(status="failed",progress=0,error="Den färdiga videofilen kunde inte återställas.",finishedAt=time.time())
     job.pop("videoPath",None)
   else:
    continue
   JOBS[job_id]=job
  persist_jobs_locked()
 except (OSError,ValueError,TypeError):
  JOBS.clear()

def env_path(name):
 raw=os.environ.get(name,"").strip()
 return Path(raw).expanduser().resolve() if raw else None

def runtime_status():
 repo,model=env_path("WAN_REPO_DIR"),env_path("WAN_MODEL_DIR")
 ffmpeg=os.environ.get("FFMPEG_PATH","ffmpeg")
 ffmpeg_path=shutil.which(ffmpeg) if not Path(ffmpeg).is_file() else ffmpeg
 repo_ready=bool(repo and (repo/"generate.py").is_file())
 model_ready=bool(model and model.is_dir() and any(model.iterdir()))
 scanner_ready=importlib.util.find_spec("opennsfw2") is not None
 gpu={"available":False,"name":None,"memoryGiB":None}
 try:
  probe=subprocess.run([sys.executable,"-c","import json,torch; ok=torch.cuda.is_available(); p=torch.cuda.get_device_properties(0) if ok else None; print(json.dumps({'available':ok,'name':p.name if p else None,'memoryGiB':round(p.total_memory/1073741824,2) if p else None}))"],capture_output=True,text=True,timeout=20,check=False)
  if probe.returncode==0: gpu.update(json.loads(probe.stdout.strip().splitlines()[-1]))
 except Exception: pass
 gpu_ready=bool(gpu["available"] and (gpu["memoryGiB"] or 0)>=8.19)
 enabled=os.environ.get("BEGAVO_ENABLE_LOCAL_VIDEO","").lower()=="true"
 ready=bool(enabled and repo_ready and model_ready and scanner_ready and ffmpeg_path and gpu_ready)
 reasons=[]
 if not enabled: reasons.append("BEGAVO-videogenerering är inte aktiverad.")
 if not repo_ready: reasons.append("Wan2.1-källkoden saknas.")
 if not model_ready: reasons.append("Wan2.1-T2V-1.3B-modellen saknas.")
 if not gpu_ready: reasons.append("Kompatibel CUDA-GPU med cirka 8,2 GB VRAM hittades inte.")
 if not ffmpeg_path: reasons.append("FFmpeg saknas.")
 if not scanner_ready: reasons.append("Lokal OpenNSFW2-säkerhetskontroll saknas.")
 return {"engine":"BEGAVO Local Video Engine","engineVersion":"0.2.0","model":"Wan2.1-T2V-1.3B","inferenceLocation":"self-hosted-server" if REMOTE_BIND else "local-device","hostedInference":False,"companionAvailable":True,"repositoryReady":repo_ready,"modelReady":model_ready,"safetyScannerReady":scanner_ready,"ffmpegReady":bool(ffmpeg_path),"gpu":gpu,"gpuReady":gpu_ready,"maxShots":MAX_SHOTS,"canGenerate":ready,"reason":"Redo för BEGAVO:s egen servervideogenerering." if ready and REMOTE_BIND else ("Redo för lokal videogenerering." if ready else " ".join(reasons))}

def safe_prompt(prompt):
 return isinstance(prompt,str) and bool(prompt.strip()) and len(prompt)<=MAX_PROMPT and not UNSAFE_PROMPT.search(prompt)

def normalize_shots(data):
 shots=data.get("shots")
 if shots is None: shots=[{"prompt":data.get("prompt","")}]
 if not isinstance(shots,list) or not 1<=len(shots)<=MAX_SHOTS: raise ValueError(f"Ange mellan 1 och {MAX_SHOTS} filmsekvenser.")
 normalized=[]
 for index,shot in enumerate(shots,1):
  if not isinstance(shot,dict) or not safe_prompt(shot.get("prompt")):
   raise ValueError(f"Filmsekvens {index} saknar giltig beskrivning eller stoppades av innehållsfiltret.")
  normalized.append({"prompt":shot["prompt"].strip(),"label":str(shot.get("label") or f"Sekvens {index}")[:80]})
 return normalized

def scan_every_frame(video_path,ffmpeg):
 with tempfile.TemporaryDirectory(prefix="begavo-frames-") as temp:
  frame_dir=Path(temp)
  cmd=[ffmpeg,"-hide_banner","-loglevel","error","-i",str(video_path),"-vsync","0",str(frame_dir/"frame-%06d.png")]
  result=subprocess.run(cmd,capture_output=True,text=True,timeout=300,check=False)
  if result.returncode!=0: return False,"Kunde inte läsa videons bildrutor."
  frames=sorted(frame_dir.glob("frame-*.png"))
  if not frames: return False,"Videon innehöll inga verifierbara bildrutor."
  try:
   import opennsfw2
   scores=opennsfw2.predict_images([str(frame) for frame in frames],batch_size=8)
   threshold=float(os.environ.get("BEGAVO_MAX_NSFW_PROBABILITY","0.01"))
   if not 0.0 < threshold < 1.0: threshold=0.01
   if len(scores)!=len(frames): return False,"Säkerhetskontrollen returnerade inte ett resultat för varje bildruta."
   for index,score in enumerate(scores,1):
    if not float(score)<threshold:
     return False,f"Säkerhetskontrollen stoppade bildruta {index}."
  except Exception:
   return False,"Säkerhetskontrollen misslyckades; filmen stoppades."
  return True,f"{len(frames)} bildrutor kontrollerades med lokal OpenNSFW2."

def run_job(job_id,shots,seed):
 repo,model=env_path("WAN_REPO_DIR"),env_path("WAN_MODEL_DIR")
 ffmpeg=os.environ.get("FFMPEG_PATH","ffmpeg")
 OUTPUT_DIR.mkdir(parents=True,exist_ok=True)
 target=OUTPUT_DIR/f"{job_id}.mp4"
 clip_paths=[]
 try:
  for index,shot in enumerate(shots,1):
   clip=OUTPUT_DIR/f"{job_id}-shot-{index:02d}.mp4"
   command=[sys.executable,str(repo/"generate.py"),"--task","t2v-1.3B","--size","832*480","--ckpt_dir",str(model),"--offload_model","True","--t5_cpu","--sample_shift","8","--sample_guide_scale","6","--frame_num","81","--base_seed",str(seed),"--prompt",shot["prompt"],"--save_file",str(clip)]
   with JOBS_LOCK:
    JOBS[job_id].update(status="generating",progress=int((index-1)/len(shots)*75),currentShot=index,totalShots=len(shots),detail=f"Skapar {shot['label']}.")
    persist_jobs_locked()
   result=subprocess.run(command,cwd=str(repo),capture_output=True,text=True,timeout=JOB_TIMEOUT_SECONDS,check=False)
   if result.returncode!=0 or not clip.is_file() or clip.stat().st_size<1024:
    raise RuntimeError(f"Wan2.1 kunde inte skapa sekvens {index}. Kontrollera modell, GPU och loggen lokalt.")
   clip_paths.append(clip)
  with tempfile.NamedTemporaryFile("w",encoding="utf-8",suffix=".txt",delete=False,dir=OUTPUT_DIR) as concat_file:
   concat_path=Path(concat_file.name)
   for clip in clip_paths: concat_file.write("file '"+clip.as_posix()+"'\n")
  try:
   joined=subprocess.run([ffmpeg,"-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",str(concat_path),"-c","copy",str(target)],capture_output=True,text=True,timeout=300,check=False)
   if joined.returncode!=0 or not target.is_file() or target.stat().st_size<1024:
    target.unlink(missing_ok=True)
    rejoined=subprocess.run([ffmpeg,"-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",str(concat_path),"-c:v","libx264","-pix_fmt","yuv420p","-an",str(target)],capture_output=True,text=True,timeout=600,check=False)
    if rejoined.returncode!=0 or not target.is_file() or target.stat().st_size<1024: raise RuntimeError("Kunde inte sammanfoga filmsekvenserna.")
  finally:
   concat_path.unlink(missing_ok=True)
  with JOBS_LOCK:
   JOBS[job_id].update(status="moderating",progress=85,detail="Kontrollerar samtliga bildrutor i den färdiga filmen.")
   persist_jobs_locked()
  safe,detail=scan_every_frame(target,ffmpeg)
  if not safe: raise RuntimeError(detail)
  with JOBS_LOCK:
   JOBS[job_id].update(status="complete",progress=100,detail=detail,videoPath=str(target),finishedAt=time.time())
   persist_jobs_locked()
 except Exception as exc:
  target.unlink(missing_ok=True)
  with JOBS_LOCK:
   JOBS[job_id].update(status="failed",progress=0,error=str(exc)[:400],finishedAt=time.time())
   persist_jobs_locked()
 finally:
  for clip in clip_paths: clip.unlink(missing_ok=True)

class Handler(BaseHTTPRequestHandler):
 server_version="BEGAVO-Local-Video/0.2"
 def log_message(self,fmt,*args): return
 def authorized(self):
  if not REMOTE_BIND: return True
  expected=os.environ.get("BEGAVO_SERVER_TOKEN","")
  supplied=self.headers.get("Authorization","")
  if len(expected)<32 or not supplied.startswith("Bearer "): return False
  return secrets.compare_digest(supplied[7:].strip(),expected)
 def origin_allowed(self):
  origin=self.headers.get("Origin","")
  if not origin: return self.authorized()
  return origin in ALLOWED_ORIGINS
 def send_payload(self,status,payload,content_type="application/json"):
  raw=payload if isinstance(payload,bytes) else json.dumps(payload,ensure_ascii=False).encode()
  self.send_response(status); self.send_header("Content-Type",content_type); self.send_header("Content-Length",str(len(raw))); self.send_header("Cache-Control","no-store"); self.send_header("X-Content-Type-Options","nosniff")
  if self.origin_allowed(): self.send_header("Access-Control-Allow-Origin",self.headers.get("Origin")); self.send_header("Vary","Origin")
  self.end_headers(); self.wfile.write(raw)
 def do_OPTIONS(self):
  # Browser preflight requests never include the bearer token. Validate the
  # allow-listed Origin here; authenticate the actual GET/POST request.
  if not self.origin_allowed(): return self.send_payload(403,{"error":"Origin not allowed."})
  self.send_response(204); self.send_header("Access-Control-Allow-Origin",self.headers.get("Origin")); self.send_header("Vary","Origin"); self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS"); self.send_header("Access-Control-Allow-Headers","Authorization, Content-Type"); self.send_header("Access-Control-Max-Age","600"); self.send_header("Access-Control-Allow-Private-Network","true"); self.end_headers()
 def do_GET(self):
  if not self.authorized(): return self.send_payload(401,{"error":"Unauthorized."})
  if not self.origin_allowed(): return self.send_payload(403,{"error":"Origin not allowed."})
  path=urlparse(self.path).path
  if path=="/health": return self.send_payload(200,runtime_status())
  match=re.fullmatch(r"/v1/jobs/([a-f0-9-]{36})(/video)?",path)
  if not match: return self.send_payload(404,{"error":"Not found."})
  job_id,video_suffix=match.groups()
  with JOBS_LOCK: job=JOBS.get(job_id)
  if not job: return self.send_payload(404,{"error":"Job not found."})
  if video_suffix:
   if job.get("status")!="complete" or not job.get("videoPath"): return self.send_payload(409,{"error":"Video is not approved and ready."})
   file_path=Path(job["videoPath"])
   if not file_path.is_file(): return self.send_payload(404,{"error":"Video file missing."})
   return self.send_payload(200,file_path.read_bytes(),"video/mp4")
  return self.send_payload(200,{k:v for k,v in job.items() if k!="videoPath"})
 def do_POST(self):
  if not self.authorized(): return self.send_payload(401,{"error":"Unauthorized."})
  if not self.origin_allowed(): return self.send_payload(403,{"error":"Origin not allowed."})
  if urlparse(self.path).path!="/v1/jobs": return self.send_payload(404,{"error":"Not found."})
  try: length=int(self.headers.get("Content-Length","0"))
  except ValueError: return self.send_payload(400,{"error":"Invalid content length."})
  if length<2 or length>MAX_BODY: return self.send_payload(413,{"error":"Invalid request size."})
  try:
   data=json.loads(self.rfile.read(length))
   if not isinstance(data,dict): raise ValueError("JSON root must be an object.")
   shots=normalize_shots(data)
  except (ValueError,TypeError,json.JSONDecodeError) as exc: return self.send_payload(422,{"error":str(exc)[:300]})
  status=runtime_status()
  if not status["canGenerate"]: return self.send_payload(503,{"error":status["reason"],"canGenerate":False})
  seed=data.get("seed",-1)
  if not isinstance(seed,int) or isinstance(seed,bool) or seed< -1 or seed>2**31-1: return self.send_payload(400,{"error":"Invalid seed."})
  if seed<0: seed=secrets.randbelow(2**31)
  job_id=str(uuid.uuid4())
  with JOBS_LOCK:
   if any(job.get("status") in {"queued","generating","moderating"} for job in JOBS.values()):
    return self.send_payload(429,{"error":"En lokal videogenerering pågår redan. Vänta tills den är klar."})
   JOBS[job_id]={"jobId":job_id,"ownerId":str(data.get("ownerId") or "")[:128],"status":"queued","progress":0,"createdAt":time.time(),"model":"Wan2.1-T2V-1.3B","totalShots":len(shots),"currentShot":0}
   persist_jobs_locked()
  threading.Thread(target=run_job,args=(job_id,shots,seed),daemon=True).start()
  return self.send_payload(202,{"jobId":job_id,"status":"queued","model":"Wan2.1-T2V-1.3B","totalShots":len(shots)})

if __name__=="__main__":
 OUTPUT_DIR.mkdir(parents=True,exist_ok=True)
 restore_jobs()
 print(f"BEGAVO Video Engine listening on http://{HOST}:{PORT} (remote auth required: {REMOTE_BIND})")
 print(json.dumps(runtime_status(),ensure_ascii=False,indent=2))
 ThreadingHTTPServer((HOST,PORT),Handler).serve_forever()
