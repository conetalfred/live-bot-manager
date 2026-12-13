from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json, os, re, shutil, subprocess, threading
from urllib.parse import urlparse, parse_qs

HOST, PORT, MAX_DEVICES = "127.0.0.1", 8765, 10
processes, lock = {}, threading.Lock()


def sdk_root():
    roots = [os.environ.get("ANDROID_SDK_ROOT"), os.environ.get("ANDROID_HOME")]
    local = os.environ.get("LOCALAPPDATA")
    if local:
        roots.append(str(Path(local) / "Android" / "Sdk"))
    for root in roots:
        if root and (Path(root) / "emulator").exists():
            return Path(root)
    found = shutil.which("emulator")
    return Path(found).parent.parent if found else None


def sdk_tool(root, relative, executable):
    if not root:
        return None
    candidates = [root / relative]
    if os.name == "nt":
        candidates += [root / relative.replace(".bat", ".exe")]
    for path in candidates:
        if path.exists():
            return path
    return None


def adb_exe(root):
    return sdk_tool(root, "platform-tools/adb.exe" if os.name == "nt" else "platform-tools/adb",
                    "adb.exe" if os.name == "nt" else "adb")


def emulator_exe(root):
    return sdk_tool(root, "emulator/emulator.exe" if os.name == "nt" else "emulator/emulator",
                    "emulator.exe" if os.name == "nt" else "emulator")


def tool_command(path):
    return ["cmd.exe", "/c", str(path)] if os.name == "nt" else [str(path)]


def find_uabea(tool_directory):
    folder = Path(tool_directory).expanduser()
    if not folder.exists() or not folder.is_dir():
        return None
    direct = folder / "UABEAvalonia.exe"
    if direct.is_file():
        return direct.resolve()
    try:
        for candidate in folder.rglob("UABEAvalonia.exe"):
            if candidate.is_file():
                return candidate.resolve()
    except OSError:
        return None
    return None


def avds(exe):
    if not exe:
        return []
    try:
        out = subprocess.run([str(exe), "-list-avds"], capture_output=True, text=True, timeout=12).stdout
        return [x.strip() for x in out.splitlines() if re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", x.strip())]
    except Exception:
        return []


def installed_images(root):
    folder = root / "system-images" if root else None
    if not folder or not folder.exists():
        return []
    result = []
    for package in folder.glob("*/*/*"):
        if package.is_dir() and re.fullmatch(r"[A-Za-z0-9_.;-]{1,120}", package.relative_to(root).as_posix().replace("/", ";")):
            result.append(package.relative_to(root).as_posix().replace("/", ";"))
    return sorted(result, reverse=True)


def device_profiles(root):
    manager = sdk_tool(root, "cmdline-tools/latest/bin/avdmanager.bat" if os.name == "nt" else "cmdline-tools/latest/bin/avdmanager",
                       "avdmanager.bat" if os.name == "nt" else "avdmanager")
    if not manager:
        return []
    try:
        out = subprocess.run(tool_command(manager) + ["list", "device", "-c"], capture_output=True, text=True, timeout=20)
        values = []
        for line in (out.stdout + "\n" + out.stderr).splitlines():
            item = line.strip()
            if re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", item) and item not in values:
                values.append(item)
        return values
    except Exception:
        return []


def active():
    with lock:
        for n in list(processes):
            if processes[n]["proc"].poll() is not None:
                processes.pop(n, None)
        return [{"slot": n, "avd": v["avd"], "port": v["port"]} for n, v in processes.items()]


class H(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def cors(self):
        origin = self.headers.get("Origin", "")
        allowed = ("http://localhost:5173", "http://127.0.0.1:5173",
                   "https://live-bot-managerweb-production.up.railway.app")
        if origin in allowed:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def out(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        root = sdk_root()
        exe = emulator_exe(root)
        if self.path in ("/api/devices", "/api/config"):
            self.out(200, {
                "agent": "online", "sdk_found": bool(exe),
                "avds": avds(exe), "running": active(),
                "system_images": installed_images(root),
                "device_profiles": device_profiles(root),
                "avdmanager_found": bool(sdk_tool(root,
                    "cmdline-tools/latest/bin/avdmanager.bat" if os.name == "nt" else "cmdline-tools/latest/bin/avdmanager",
                    "avdmanager.bat" if os.name == "nt" else "avdmanager"))
            })
        elif urlparse(self.path).path == "/api/apps":
            query = parse_qs(urlparse(self.path).query)
            try:
                slot = int(query.get("slot", ["0"])[0])
            except ValueError:
                return self.out(400, {"error": "Espacio inválido."})
            current = active()
            device = next((x for x in current if x["slot"] == slot), None)
            adb = adb_exe(root)
            if not device:
                return self.out(409, {"error": "Inicia primero este dispositivo Android."})
            if not adb:
                return self.out(400, {"error": "No se encontró ADB. Instala Android SDK Platform-Tools."})
            serial = "emulator-" + str(device["port"])
            try:
                state = subprocess.run([str(adb), "-s", serial, "get-state"], capture_output=True, text=True, timeout=8)
                if state.returncode != 0 or "device" not in state.stdout:
                    return self.out(409, {"error": "Android todavía está iniciando. Espera y actualiza."})
                result = subprocess.run([str(adb), "-s", serial, "shell", "pm", "list", "packages", "-3"],
                                        capture_output=True, text=True, timeout=20)
                if result.returncode != 0:
                    return self.out(500, {"error": "No se pudieron consultar las aplicaciones."})
                packages = sorted(set(line.strip().replace("package:", "", 1) for line in result.stdout.splitlines()
                                      if re.fullmatch(r"package:[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+", line.strip())))
                self.out(200, {"slot": slot, "serial": serial, "packages": packages})
            except subprocess.TimeoutExpired:
                self.out(504, {"error": "ADB tardó demasiado en responder."})
        elif self.path == "/health":
            self.out(200, {"status": "ok", "scope": "local-device"})
        else:
            self.out(404, {"error": "Ruta no encontrada."})

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size > 4096:
                return self.out(413, {"error": "Solicitud demasiado grande."})
            data = json.loads(self.rfile.read(size) or b"{}")
            if self.path == "/api/unity/launch":
                if os.name != "nt":
                    return self.out(400, {"error": "La integración de UABEAvalonia está disponible en Windows."})
                tool_directory = str(data.get("tool_directory", "")).strip()
                if not tool_directory or len(tool_directory) > 1024:
                    return self.out(400, {"error": "Indica la carpeta donde está UABEAvalonia.exe."})
                executable = find_uabea(tool_directory)
                if not executable:
                    return self.out(404, {"error": "No se encontró UABEAvalonia.exe en la carpeta indicada ni en sus subcarpetas."})
                try:
                    subprocess.Popen([str(executable)], cwd=str(executable.parent),
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
                except OSError as error:
                    return self.out(500, {"error": "No se pudo iniciar UABEAvalonia: " + str(error)[:180]})
                return self.out(202, {"status": "launched", "executable": str(executable)})
            slot = int(data.get("slot", 0))
            if not 1 <= slot <= MAX_DEVICES:
                return self.out(400, {"error": "Espacio inválido."})
            root = sdk_root()
            exe = emulator_exe(root)
            if not exe:
                return self.out(400, {"error": "No se encontró Android Emulator. Instala Android Studio y Android Emulator desde SDK Manager."})

            if self.path in ("/api/apps/install", "/api/apps/launch", "/api/apps/stop"):
                adb = adb_exe(root)
                if not adb:
                    return self.out(400, {"error": "No se encontró ADB. Instala Android SDK Platform-Tools."})
                with lock:
                    current = processes.get(slot)
                    if not current or current["proc"].poll() is not None:
                        return self.out(409, {"error": "Inicia primero este dispositivo Android."})
                    serial = "emulator-" + str(current["port"])
                if self.path == "/api/apps/install":
                    apk_path = Path(str(data.get("apk_path", "")).strip()).expanduser()
                    if apk_path.suffix.lower() != ".apk" or not apk_path.is_file():
                        return self.out(400, {"error": "Indica una ruta local válida a un archivo .apk."})
                    result = subprocess.run([str(adb), "-s", serial, "install", "-r", str(apk_path)],
                                            capture_output=True, text=True, timeout=240)
                    if result.returncode != 0:
                        return self.out(400, {"error": (result.stderr or result.stdout or "No se pudo instalar el APK.")[-700:]})
                    return self.out(200, {"status": "installed", "slot": slot, "detail": (result.stdout or "Instalación completada.")[-300:]})
                package = str(data.get("package", "")).strip()
                if not re.fullmatch(r"[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+", package):
                    return self.out(400, {"error": "Identificador de aplicación inválido."})
                command = ([str(adb), "-s", serial, "shell", "monkey", "-p", package, "1"]
                           if self.path == "/api/apps/launch" else
                           [str(adb), "-s", serial, "shell", "am", "force-stop", package])
                result = subprocess.run(command, capture_output=True, text=True, timeout=25)
                if result.returncode != 0 or (self.path == "/api/apps/launch" and "No activities found" in (result.stdout + result.stderr)):
                    return self.out(400, {"error": (result.stderr or result.stdout or "No se pudo ejecutar la acción.")[-500:]})
                return self.out(200, {"status": "ok", "slot": slot, "package": package})

            if self.path == "/api/devices/create":
                image = str(data.get("system_image", ""))
                device = str(data.get("device", ""))
                if image not in installed_images(root):
                    return self.out(400, {"error": "Selecciona una imagen Android instalada y válida."})
                if device not in device_profiles(root):
                    return self.out(400, {"error": "Selecciona un perfil de dispositivo válido."})
                manager = sdk_tool(root, "cmdline-tools/latest/bin/avdmanager.bat" if os.name == "nt" else "cmdline-tools/latest/bin/avdmanager",
                                   "avdmanager.bat" if os.name == "nt" else "avdmanager")
                if not manager:
                    return self.out(400, {"error": "Faltan Android SDK Command-line Tools. Instálalas desde SDK Manager."})
                name = "LBM_Slot_" + str(slot)
                if name in avds(exe):
                    return self.out(409, {"error": "Este espacio ya tiene un AVD. Selecciónalo para iniciarlo."})
                command = tool_command(manager) + ["create", "avd", "-n", name, "-k", image, "-d", device, "--force"]
                result = subprocess.run(command, input="no\n", capture_output=True, text=True, timeout=180)
                if result.returncode != 0 or name not in avds(exe):
                    detail = (result.stderr or result.stdout or "No se pudo crear el AVD.")[-500:]
                    return self.out(500, {"error": detail})
                return self.out(201, {"status": "created", "slot": slot, "avd": name})

            with lock:
                current = processes.get(slot)
                if self.path == "/api/devices/start":
                    avd = str(data.get("avd", ""))
                    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", avd):
                        return self.out(400, {"error": "Nombre AVD inválido."})
                    if current and current["proc"].poll() is None:
                        return self.out(409, {"error": "Este espacio ya está ejecutándose."})
                    if avd not in avds(exe):
                        return self.out(404, {"error": "No se encontró ese AVD. Créalo primero."})
                    if any(x["avd"] == avd and x["proc"].poll() is None for x in processes.values()):
                        return self.out(409, {"error": "Ese AVD ya está asignado a otro espacio."})
                    port = 5554 + (slot - 1) * 2
                    flags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) if os.name == "nt" else 0
                    proc = subprocess.Popen([str(exe), "-avd", avd, "-port", str(port), "-no-boot-anim"],
                                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags)
                    processes[slot] = {"avd": avd, "port": port, "proc": proc}
                    return self.out(202, {"status": "starting", "slot": slot, "avd": avd, "port": port})

                if self.path == "/api/devices/stop":
                    if not current or current["proc"].poll() is not None:
                        return self.out(404, {"error": "Este espacio no está ejecutándose."})
                    try:
                        subprocess.run(["adb", "-s", "emulator-" + str(current["port"]), "emu", "kill"],
                                       capture_output=True, timeout=8)
                    except Exception:
                        pass
                    if current["proc"].poll() is None:
                        current["proc"].terminate()
                    processes.pop(slot, None)
                    return self.out(200, {"status": "stopping", "slot": slot})

                return self.out(404, {"error": "Ruta no encontrada."})
        except subprocess.TimeoutExpired:
            self.out(504, {"error": "La operación tardó demasiado. Revisa Android Studio y el SDK."})
        except (ValueError, json.JSONDecodeError):
            self.out(400, {"error": "Solicitud inválida."})
        except Exception as error:
            self.out(500, {"error": "Error local: " + str(error)[:160]})


if __name__ == "__main__":
    print("LIVE BOT MANAGER Local Agent (Android + Unity) - solo local en 127.0.0.1:8765")
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
