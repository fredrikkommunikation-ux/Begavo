#!/usr/bin/env python3
"""Loopback-only local companion for official Wan2.1 T2V-1.3B.
Generation fails closed unless model, CUDA, FFmpeg and per-frame scanner are ready.
"""
from __future__ import annotations
import importlib.util, json, os, re, shutil, subprocess, sys, tempfile, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT=Path(__file__).resolve().parent
OUTPUT_DIR=ROOT/"outputs"
HOST,PORT="127.0.0.1",8765
MAX_BODY,MAX_PROMPT=24*1024,1600
JOB_TIMEOUT_SECONDS=1800
ALLOWED_ORIGINS={
 "https://begavo.se","https://www.begavo.se",
 "https://begavo-neural-director-preview.fredrik-kommunikation.workers.dev",
 "http://localhost:8000","http://127.0.0.1:8000"
}
UNSAFE_PROMPT=re.compile(r"\b(porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit|naken|nakenhet|nude|nudity|erotisk|erotik|sexscen|sexuell handling|blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch)\b",re.I)
JOBS={}
JOBS_LOCK=threading.Lock()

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
 if not enabled: reasons.append("Lokal videogenerering är inte aktiverad.")
 if not repo_ready: reasons.append("Wan2.1-källkoden saknas.")
 if not model_ready: reasons.append("Wan2.1-T2V-1.3B-modellen saknas.")
 if not gpu_ready: reasons.append("Kompatibel CUDA-GPU med cirka 8,2 GB VRAM hittades inte.")
 if not ffmpeg_path: reasons.append("FFmpeg saknas.")
 if not scanner_ready: reasons.append("Säkerhetskontroll för varje videobildruta saknas.")
 return {"engine":"BEGAVO Local Video Engine","engineVersion":"0.1.0","model":"Wan2.1-T2V-1.3B","inferenceLocation":"local-device","hostedInference":False,"companionAvailable":True,"repositoryReady":repo_ready,"modelReady":model_ready,"safetyScannerReady":scanner_ready,"ffmpegReady":bool(ffmpeg_path),"gpu":gpu,"gpuReady":gpu_ready,"canGenerate":ready,"reason":"Redo för lokal videogenerering." if ready else " ".join(reasons)}

def safe_prompt(prompt):
 return bool(prompt and len(prompt)<=MAX_PROMPT and not UNSAFE_PROMPT.search(prompt))

def scan_every_frame(video_path,ffmpeg):
 with tempfile.TemporaryDirectory(prefix="begavo-frames-") as temp:
  frame_dir=Path(temp)
  cmd=[ffmpeg,"-hide_banner","-loglevel","error","-i",str(video_path),"-vsync","0",str(frame_dir/"frame-%06d.png")]
  result=subprocess.run(cmd,capture_output=True,text=True,timeout=180,check=False)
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

def run_job(job_id,prompt,seed):
 repo,model=env_path("WAN_REPO_DIR"),env_path("WAN_MODEL_DIR")
 ffmpeg=os.environ.get("FFMPEG_PATH","ffmpeg")
 OUTPUT_DIR.mkdir(parents=True,exist_ok=True)
 target=OUTPUT_DIR/f"{job_id}.mp4"
 with JOBS_LOCK: JOBS[job_id]["status"]="generating"; JOBS[job_id]["progress"]=5
 command=[sys.executable,str(repo/"generate.py"),"--task","t2v-1.3B","--size","832*480","--ckpt_dir",str(model),"--offload_model","True","--t5_cpu","--sample_shift","8","--sample_guide_scale","6","--frame_num","81","--base_seed",str(seed),"--prompt",prompt,"--save_file",str(target)]
 try:
  result=subprocess.run(command,cwd=str(repo),capture_output=True,text=True,timeout=JOB_TIMEOUT_SECONDS,check=False)
  if result.returncode!=0 or not target.is_file() or target.stat().st_size<1024:
   raise RuntimeError("Wan2.1 kunde inte skapa en giltig video. Kontrollera modell och GPU.")
  with JOBS_LOCK: JOBS[job_id]["status"]="moderating"; JOBS[job_id]["progress"]=85
  safe,detail=scan_every_frame(target,ffmpeg)
  if not safe: target.unlink(missing_ok=True); raise RuntimeError(detail)
  with JOBS_LOCK: JOBS[job_id].update(status="complete",progress=100,detail=detail,videoPath=str(target),finishedAt=time.time())
 except Exception as exc:
  target.unlink(missing_ok=True)
  with JOBS_LOCK: JOBS[job_id].update(status="failed",progress=0,error=str(exc)[:400],finishedAt=time.time())

class Handler(BaseHTTPRequestHandler):
 server_version="BEGAVO-Local-Video/0.1"
 def log_message(self,fmt,*args): return
 def origin_allowed(self): return self.headers.get("Origin","") in ALLOWED_ORIGINS
 def send_payload(self,status,payload,content_type="application/json"):
  raw=payload if isinstance(payload,bytes) else json.dumps(payload).encode()
  self.send_response(status); self.send_header("Content-Type",content_type); self.send_header("Content-Length",str(len(raw))); self.send_header("Cache-Control","no-store"); self.send_header("X-Content-Type-Options","nosniff")
  if self.origin_allowed(): self.send_header("Access-Control-Allow-Origin",self.headers.get("Origin")); self.send_header("Vary","Origin")
  self.end_headers(); self.wfile.write(raw)
 def do_OPTIONS(self):
  if not self.origin_allowed(): return self.send_payload(403,{"error":"Origin not allowed."})
  self.send_response(204); self.send_header("Access-Control-Allow-Origin",self.headers.get("Origin")); self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS"); self.send_header("Access-Control-Allow-Headers","Content-Type"); self.send_header("Access-Control-Max-Age","600"); self.send_header("Access-Control-Allow-Private-Network","true"); self.end_headers()
 def do_GET(self):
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
  if not self.origin_allowed(): return self.send_payload(403,{"error":"Origin not allowed."})
  if urlparse(self.path).path!="/v1/jobs": return self.send_payload(404,{"error":"Not found."})
  length=int(self.headers.get("Content-Length","0"))
  if length<2 or length>MAX_BODY: return self.send_payload(413,{"error":"Invalid request size."})
  try: data=json.loads(self.rfile.read(length))
  except Exception: return self.send_payload(400,{"error":"Invalid JSON."})
  prompt=str(data.get("prompt","")).strip()
  if not safe_prompt(prompt): return self.send_payload(422,{"error":"BEGAVO blockerar pornografiskt och sexuellt explicit innehåll före AI-generering."})
  status=runtime_status()
  if not status["canGenerate"]: return self.send_payload(503,{"error":status["reason"],"canGenerate":False})
  with JOBS_LOCK:
   active=any(job.get("status") in {"queued","generating","moderating"} for job in JOBS.values())
  if active: return self.send_payload(429,{"error":"En lokal videogenerering pågår redan. Vänta tills den är klar."})
  seed=data.get("seed",-1)
  if not isinstance(seed,int) or seed< -1 or seed>2**31-1: return self.send_payload(400,{"error":"Invalid seed."})
  job_id=str(uuid.uuid4())
  with JOBS_LOCK: JOBS[job_id]={"jobId":job_id,"status":"queued","progress":0,"createdAt":time.time(),"model":"Wan2.1-T2V-1.3B"}
  threading.Thread(target=run_job,args=(job_id,prompt,seed),daemon=True).start()
  return self.send_payload(202,{"jobId":job_id,"status":"queued","model":"Wan2.1-T2V-1.3B"})

if __name__=="__main__":
 OUTPUT_DIR.mkdir(parents=True,exist_ok=True)
 print("BEGAVO Local Video Engine listening on http://127.0.0.1:8765")
 print(json.dumps(runtime_status(),ensure_ascii=False,indent=2))
 ThreadingHTTPServer((HOST,PORT),Handler).serve_forever()
