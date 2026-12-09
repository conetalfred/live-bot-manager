from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json, os, re, shutil, subprocess, threading
HOST, PORT, MAX_DEVICES = "127.0.0.1", 8765, 10
processes, lock = {}, threading.Lock()
def sdk_path():
    roots=[os.environ.get("ANDROID_SDK_ROOT"),os.environ.get("ANDROID_HOME")]
    local=os.environ.get("LOCALAPPDATA")
    if local: roots.append(str(Path(local)/"Android"/"Sdk"))
    for root in roots:
        if root:
            p=Path(root)/"emulator"/("emulator.exe" if os.name=="nt" else "emulator")
            if p.exists(): return p
    found=shutil.which("emulator")
    return Path(found) if found else None
def avds(exe):
    if not exe: return []
    try:
        out=subprocess.run([str(exe),"-list-avds"],capture_output=True,text=True,timeout=12).stdout
        return [x.strip() for x in out.splitlines() if re.fullmatch(r"[A-Za-z0-9_.-]{1,80}",x.strip())]
    except Exception: return []
def active():
    with lock:
        for n in list(processes):
            if processes[n]["proc"].poll() is not None: processes.pop(n,None)
        return [{"slot":n,"avd":v["avd"],"port":v["port"]} for n,v in processes.items()]
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def cors(self):
        o=self.headers.get("Origin","")
        if o in ("http://localhost:5173","http://127.0.0.1:5173","https://live-bot-managerweb-production.up.railway.app"):
            self.send_header("Access-Control-Allow-Origin",o); self.send_header("Vary","Origin")
            self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers","Content-Type")
            self.send_header("Access-Control-Allow-Private-Network","true")
    def out(self,code,data):
        b=json.dumps(data).encode(); self.send_response(code)
        self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(b))); self.cors(); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self): self.send_response(204); self.cors(); self.end_headers()
    def do_GET(self):
        if self.path=="/api/devices":
            exe=sdk_path(); self.out(200,{"agent":"online","sdk_found":bool(exe),"avds":avds(exe),"running":active()})
        elif self.path=="/health": self.out(200,{"status":"ok","scope":"local-device"})
        else: self.out(404,{"error":"Ruta no encontrada."})
    def do_POST(self):
        try:
            size=int(self.headers.get("Content-Length","0"))
            if size>4096: return self.out(413,{"error":"Solicitud demasiado grande."})
            data=json.loads(self.rfile.read(size) or b"{}"); slot=int(data.get("slot",0))
            if not 1<=slot<=MAX_DEVICES: return self.out(400,{"error":"Espacio inválido."})
            exe=sdk_path()
            if not exe: return self.out(400,{"error":"No se encontró Android Emulator. Instala Android Studio y Android Emulator desde SDK Manager."})
            with lock:
                current=processes.get(slot)
                if self.path=="/api/devices/start":
                    avd=str(data.get("avd",""))
                    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}",avd): return self.out(400,{"error":"Nombre AVD inválido."})
                    if current and current["proc"].poll() is None: return self.out(409,{"error":"Este espacio ya está ejecutándose."})
                    if avd not in avds(exe): return self.out(404,{"error":"No se encontró ese AVD. Créalo en Android Studio."})
                    if any(x["avd"]==avd and x["proc"].poll() is None for x in processes.values()): return self.out(409,{"error":"Ese AVD ya está asignado a otro espacio."})
                    port=5554+(slot-1)*2; flags=getattr(subprocess,"CREATE_NEW_PROCESS_GROUP",0) if os.name=="nt" else 0
                    proc=subprocess.Popen([str(exe),"-avd",avd,"-port",str(port),"-no-boot-anim"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=flags)
                    processes[slot]={"avd":avd,"port":port,"proc":proc}
                    return self.out(202,{"status":"starting","slot":slot,"avd":avd,"port":port})
                if self.path=="/api/devices/stop":
                    if not current or current["proc"].poll() is not None: return self.out(404,{"error":"Este espacio no está ejecutándose."})
                    current["proc"].terminate(); processes.pop(slot,None); return self.out(200,{"status":"stopping","slot":slot})
                self.out(404,{"error":"Ruta no encontrada."})
        except (ValueError,json.JSONDecodeError): self.out(400,{"error":"Solicitud inválida."})
        except Exception as e: self.out(500,{"error":"Error local: "+str(e)[:160]})
if __name__=="__main__":
    print("LIVE BOT MANAGER Android Agent - solo local en 127.0.0.1:8765")
    ThreadingHTTPServer((HOST,PORT),H).serve_forever()
