"""GameFinder local web application and Windows game-library API."""
from __future__ import annotations

import json
import ctypes
from ctypes import wintypes
import os
import secrets
import socket
import subprocess
import sys
import threading
import time
import webbrowser
import tempfile
import hashlib
import urllib.request
import re
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

import scanner
try:
    import pystray
except ImportError:
    pystray = None

APP = "GameFinder"
APP_VERSION = "2.1.2"
GITHUB_RELEASE_API = "https://api.github.com/repos/CptnMathh/GameFinder/releases/latest"
ROOT = Path(__file__).resolve().parent
WEB_ROOT = Path(getattr(sys, "_MEIPASS", ROOT)) / "web"
DEFAULT_SETTINGS = scanner.DEFAULT_SETTINGS
settings_lock = threading.RLock()
scan_lock = threading.Lock()
scan_status = {"running": False, "progress": "Prêt", "found": 0, "finished": True, "error": ""}
token = secrets.token_urlsafe(24)
tray_icon = None
server_instance = None
app_url = ""


def latest_github_release() -> dict:
    request = urllib.request.Request(GITHUB_RELEASE_API, headers={
        "Accept": "application/vnd.github+json", "User-Agent": "GameFinder-Updater"
    })
    with urllib.request.urlopen(request, timeout=8) as response:
        release = json.loads(response.read(2_000_000).decode("utf-8"))
    assets = release.get("assets") or []
    exe_assets = [asset for asset in assets if str(asset.get("name", "")).lower().endswith(".exe")]
    exe_assets.sort(key=lambda asset: ("gamefinder" not in str(asset.get("name", "")).lower(), len(str(asset.get("name", "")))))
    tag = str(release.get("tag_name") or "").strip()
    version = tag.lstrip("vV")
    return {
        "version": version,
        "tag": tag,
        "name": str(release.get("name") or tag),
        "url": str(release.get("html_url") or "https://github.com/CptnMathh/GameFinder/releases"),
        "asset": ({"name": str(exe_assets[0].get("name", "")), "url": str(exe_assets[0].get("browser_download_url", "")), "digest": str(exe_assets[0].get("digest") or "")} if exe_assets else None),
        "current_version": APP_VERSION,
        "frozen": bool(getattr(sys, "frozen", False)),
    }


def version_tuple(value: str) -> tuple[int, ...]:
    parts = [int(part) for part in re.findall(r"\d+", value)[:4]] or [0]
    return tuple((parts + [0, 0, 0, 0])[:4])


def start_exe_update(asset_url: str) -> tuple[bool, str]:
    """Download the official latest release and replace this frozen executable after exit."""
    if os.name != "nt" or not getattr(sys, "frozen", False):
        return False, "La mise à jour automatique nécessite la version GameFinder.exe installée."
    release = latest_github_release()
    asset = release.get("asset") or {}
    if version_tuple(release.get("version", "")) <= version_tuple(APP_VERSION):
        return False, "Aucune nouvelle version n’est disponible."
    if not asset_url or asset_url != asset.get("url"):
        return False, "Le fichier proposé ne correspond plus à la dernière version GitHub. Vérifie à nouveau."
    parsed_asset = urlparse(asset_url)
    if parsed_asset.scheme != "https" or parsed_asset.hostname not in {"github.com", "objects.githubusercontent.com"}:
        return False, "Adresse de téléchargement GitHub invalide."
    target = Path(sys.executable).resolve()
    try:
        probe = target.parent / f".gamefinder-write-check-{os.getpid()}"
        probe.write_bytes(b"")
        probe.unlink()
    except OSError as exc:
        return False, f"GameFinder n’a pas les droits pour remplacer son fichier dans {target.parent} : {exc}"
    temp_dir = Path(tempfile.mkdtemp(prefix="GameFinder-update-"))
    staged = temp_dir / target.name
    request = urllib.request.Request(asset_url, headers={"User-Agent": "GameFinder-Updater"})
    digest = hashlib.sha256()
    with urllib.request.urlopen(request, timeout=30) as response, staged.open("wb") as output:
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > 2 * 1024 * 1024 * 1024:
                raise ValueError("Le fichier de mise à jour dépasse la taille maximale autorisée.")
            digest.update(chunk)
            output.write(chunk)
    if staged.stat().st_size < 1_000_000:
        raise ValueError("Le fichier téléchargé semble incomplet.")
    with staged.open("rb") as downloaded:
        if downloaded.read(2) != b"MZ":
            raise ValueError("GitHub n’a pas fourni un exécutable Windows valide.")
    expected = str(asset.get("digest") or "")
    if expected.startswith("sha256:") and digest.hexdigest().lower() != expected[7:].lower():
        raise ValueError("La vérification de sécurité du fichier téléchargé a échoué.")
    ps1 = temp_dir / "replace-and-restart.ps1"
    quote = lambda value: "'" + str(value).replace("'", "''") + "'"
    log_file = Path(tempfile.gettempdir()) / "GameFinder-update.log"
    # NB: no DETACHED_PROCESS here — it kills powershell.exe instantly because
    # it is a console app. A hidden STARTUPINFO keeps the console window hidden
    # while the process stays alive after GameFinder exits.
    ps1.write_text(
        "$ErrorActionPreference='Stop'\n"
        f"$log={quote(log_file)}\n"
        "\"start $(Get-Date -Format o)\" | Out-File -FilePath $log -Encoding utf8\n"
        f"$pidToWait={os.getpid()}\n"
        "try { Wait-Process -Id $pidToWait -Timeout 120 -ErrorAction SilentlyContinue } catch {}\n"
        "\"wait done\" | Out-File -FilePath $log -Append -Encoding utf8\n"
        "$copied=$false\n"
        "for($i=0;$i -lt 30 -and -not $copied;$i++){\n"
        f"  try {{ Copy-Item -LiteralPath {quote(staged)} -Destination {quote(target)} -Force; $copied=$true }}\n"
        "  catch { Start-Sleep -Seconds 1 }\n"
        "}\n"
        "if(-not $copied){ \"copy failed\" | Out-File -FilePath $log -Append -Encoding utf8; exit 1 }\n"
        "\"copied\" | Out-File -FilePath $log -Append -Encoding utf8\n"
        # The app is considered launched only when it rewrites server-session.json
        # (written once the local server is up). A bootloader error dialog keeps the
        # process alive, so HasExited alone is not a reliable success signal.
        "$sessionFile = " + quote(str(Path(os.environ.get('APPDATA', tempfile.gettempdir())) / 'GameFinder' / 'server-session.json')) + "\n"
        "$before = [datetime]::MinValue\n"
        "if(Test-Path $sessionFile){ $before=(Get-Item $sessionFile).LastWriteTimeUtc }\n"
        "$launched=$false\n"
        # Leave the AV/SmartScreen a moment to finish scanning the fresh exe.
        "Start-Sleep -Seconds 3\n"
        "for($i=0;$i -lt 5 -and -not $launched;$i++){\n"
        "  $p=$null\n"
        "  try {\n"
        "    $p=Start-Process -FilePath " + quote(target) + " -PassThru\n"
        "    $deadline=(Get-Date).AddSeconds(45)\n"
        "    while((Get-Date) -lt $deadline){\n"
        "      Start-Sleep -Milliseconds 700\n"
        "      if((Test-Path $sessionFile) -and (Get-Item $sessionFile).LastWriteTimeUtc -gt $before){ $launched=$true; break }\n"
        "      if($p -and $p.HasExited){ break }\n"
        "    }\n"
        "    if(-not $launched){\n"
        # Diagnose bootloader failures: is python313.dll missing from the _MEI dir?
        "      $mei = Get-ChildItem $env:TEMP -Directory -Filter '_MEI*' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1\n"
        "      $dll = if($mei){ if(Test-Path (Join-Path $mei.FullName 'python313.dll')){'present'}else{'MISSING'} } else {'no-mei-dir'}\n"
        "      \"launch attempt $($i+1): no session ($($p.HasExited)) mei=$($mei.Name) python313.dll=$dll\" | Out-File -FilePath $log -Append -Encoding utf8\n"
        "      if($p){ try { & taskkill /PID $($p.Id) /T /F 2>$null | Out-Null } catch {} }\n"
        "      Start-Sleep -Seconds 2\n"
        "    }\n"
        "  } catch { \"start failed: $_\" | Out-File -FilePath $log -Append -Encoding utf8; if($p){ try { & taskkill /PID $($p.Id) /T /F 2>$null | Out-Null } catch {} }; Start-Sleep -Seconds 2 }\n"
        "}\n"
        f"Remove-Item -LiteralPath {quote(temp_dir)} -Recurse -Force -ErrorAction SilentlyContinue\n",
        encoding="utf-8",
    )
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = 0  # SW_HIDE
    subprocess.Popen(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", str(ps1)],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     startupinfo=startup, cwd=str(target.parent))
    return True, "Téléchargement terminé. GameFinder va redémarrer avec la nouvelle version."


def get_settings() -> dict:
    data = scanner.load_json("settings.json", DEFAULT_SETTINGS.copy())
    for key, value in DEFAULT_SETTINGS.items():
        data.setdefault(key, value)
    ignored = data.setdefault("ignored", [])
    for key in data.pop("hidden", []):
        old = next((g for g in games if g.key == key), None)
        record = {"key": key, "name": old.name if old else "Élément ignoré", "path": old.path if old else ""}
        if not any((x.get("key") if isinstance(x, dict) else x) == key for x in ignored): ignored.append(record)
    sample = Path(r"D:\SteamLibrary\steamapps\common")
    if not data["locations"] and sample.is_dir():
        data["locations"] = [str(sample)]
        scanner.save_json("settings.json", data)
    return data


def load_games() -> list[scanner.Game]:
    saved = scanner.load_json("games.json", [])
    games = []
    for row in saved:
        try:
            allowed = set(scanner.Game.__dataclass_fields__)
            game = scanner.Game(**{key: value for key, value in row.items() if key in allowed})
            if game.source == "Dossier scanné":
                game.source = "Crack"
            if Path(game.path).is_dir():
                if game.app_id and game.controller_support == "unknown":
                    metadata = scanner.load_json("metadata.json", {}).get(game.app_id, {})
                    game.controller_support = scanner.controller_support(metadata.get("categories", []))
                games.append(game)
        except (TypeError, ValueError):
            continue
    return games


games = load_games()
settings = get_settings()
games = [g for g in games if not any((x.get("key") if isinstance(x, dict) else x) == g.key for x in settings.get("ignored", []))]
play_stats = scanner.load_json("stats.json", {})
stats_lock = threading.Lock()


def track_play_time(key: str, proc, started: float) -> None:
    def watch():
        try:
            proc.wait()
        except Exception:
            return
        secs = int(time.time() - started)
        if not 5 <= secs <= 30 * 86400:
            return
        with stats_lock:
            entry = play_stats.setdefault(key, {"launches": 0})
            entry["seconds"] = int(entry.get("seconds", 0)) + secs
            scanner.save_json("stats.json", play_stats)
    threading.Thread(target=watch, daemon=True).start()


# --- Game launch watcher -------------------------------------------------
# Tracks a launched game: minimizes the GameFinder window while it runs and
# restores it when the game exits. Waiting uses OS handles / sparse polling,
# so it costs essentially no CPU.
launch_sessions = {}
launch_sessions_lock = threading.Lock()
_launch_session_seq = 0


def _gf_window_handles() -> tuple:
    """(exact, loose) GameFinder window handles.

    exact = title is exactly 'GameFinder' (the dedicated --app window).
    loose = title merely contains it (e.g. 'GameFinder — Mozilla Firefox').
    """
    if os.name != "nt":
        return [], []
    exact, loose = [], []
    user32 = ctypes.windll.user32
    WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

    def _cb(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd):
            length = user32.GetWindowTextLengthW(hwnd)
            if length:
                buf = ctypes.create_unicode_buffer(length + 1)
                user32.GetWindowTextW(hwnd, buf, length + 1)
                title = buf.value.strip().casefold()
                if title == "gamefinder":
                    exact.append(hwnd)
                elif "gamefinder" in title:
                    loose.append(hwnd)
        return True

    user32.EnumWindows(WNDENUMPROC(_cb), 0)
    return exact, loose


def _set_gamefinder_windows(minimize: bool) -> None:
    if os.name != "nt":
        return
    user32 = ctypes.windll.user32
    exact, loose = _gf_window_handles()
    for hwnd in (exact or loose):  # prefer the dedicated app window over a normal browser window
        try:
            if minimize:
                user32.ShowWindowAsync(hwnd, 6)  # SW_MINIMIZE
            else:
                user32.ShowWindowAsync(hwnd, 9)  # SW_RESTORE
                user32.keybd_event(0x12, 0, 0, 0)   # ALT tap unlocks SetForegroundWindow
                user32.keybd_event(0x12, 0, 2, 0)
                user32.SetForegroundWindow(hwnd)
                user32.BringWindowToTop(hwnd)
        except Exception:
            pass


def _pid_visible_window(pid: int) -> bool:
    """True if the process owns at least one visible titled top-level window."""
    if os.name != "nt" or not pid:
        return False
    user32 = ctypes.windll.user32
    WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    found = []

    def _cb(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd):
            wpid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(wpid))
            if wpid.value == pid:
                length = user32.GetWindowTextLengthW(hwnd)
                if length:
                    buf = ctypes.create_unicode_buffer(length + 1)
                    user32.GetWindowTextW(hwnd, buf, length + 1)
                    if buf.value.strip():
                        found.append(hwnd)
        return True

    user32.EnumWindows(WNDENUMPROC(_cb), 0)
    return bool(found)


def _find_process(image_name: str):
    """Return the pid of the first process whose exe name matches, else None."""
    if os.name != "nt" or not image_name:
        return None
    image = image_name.casefold()
    kernel32 = ctypes.windll.kernel32

    class PROCESSENTRY32W(ctypes.Structure):
        _fields_ = [("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD),
                    ("th32ProcessID", wintypes.DWORD), ("th32DefaultHeapID", ctypes.c_size_t),
                    ("th32ModuleID", wintypes.DWORD), ("cntThreads", wintypes.DWORD),
                    ("th32ParentProcessID", wintypes.DWORD), ("pcPriClassBase", ctypes.c_long),
                    ("dwFlags", wintypes.DWORD), ("szExeFile", wintypes.WCHAR * 260)]

    kernel32.CreateToolhelp32Snapshot.restype = ctypes.c_void_p
    kernel32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    kernel32.Process32FirstW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    kernel32.Process32NextW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    snap = kernel32.CreateToolhelp32Snapshot(0x2, 0)  # TH32CS_SNAPPROCESS
    if not snap or snap == ctypes.c_void_p(-1).value:
        return None
    try:
        entry = PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        ok = kernel32.Process32FirstW(snap, ctypes.byref(entry))
        while ok:
            if entry.szExeFile.casefold() == image:
                return entry.th32ProcessID
            ok = kernel32.Process32NextW(snap, ctypes.byref(entry))
        return None
    finally:
        kernel32.CloseHandle(snap)


def _process_running(image_name: str) -> bool:
    return _find_process(image_name) is not None


def _wait_image_start(image: str, cancel: threading.Event, timeout: float = 1200.0):
    """Poll until the game process appears; returns its pid or None."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        if cancel.is_set():
            return None
        pid = _find_process(image)
        if pid:
            return pid
        cancel.wait(2.5)
    return None


def _wait_game_window(pid: int, cancel: threading.Event, timeout: float = 120.0) -> bool:
    """Wait until the game process owns a visible window (loading screens etc.)."""
    deadline = time.time() + timeout
    while time.time() < deadline and not cancel.is_set():
        if _pid_visible_window(pid):
            return True
        cancel.wait(1.0)
    return _pid_visible_window(pid)


def _wait_image_gone(image: str, cancel: threading.Event) -> None:
    misses = 0
    while not cancel.is_set():
        if _process_running(image):
            misses = 0
        else:
            misses += 1
            if misses >= 2:  # two consecutive misses = really closed
                return
        cancel.wait(3.0)


def _launch_watch(sess: dict) -> None:
    cancel = sess["cancel"]
    proc = sess.get("proc")
    image = sess.get("image") or ""
    minimized = False

    def minimize():
        nonlocal minimized
        if not minimized:
            _set_gamefinder_windows(True)
            minimized = True

    def restore():
        nonlocal minimized
        if minimized:
            _set_gamefinder_windows(False)
            minimized = False

    try:
        if proc is not None:
            # wait for the game window, but bail out early if the process
            # already died and no replacement image is running
            deadline = time.time() + 120
            while time.time() < deadline and not cancel.is_set():
                if _pid_visible_window(proc.pid):
                    break
                if proc.poll() is not None and (not image or _find_process(image) is None):
                    sess["state"] = "done"
                    return
                cancel.wait(1.0)
            if cancel.is_set():
                sess["state"] = "cancelled"
                return
            if proc.poll() is not None and (not image or _find_process(image) is None):
                sess["state"] = "done"  # launcher died and nothing else is running
                return
            sess["state"] = "running"
            minimize()
            while proc.poll() is None and not cancel.wait(1.0):
                pass
            if cancel.is_set():
                restore()
                sess["state"] = "cancelled"
                return
            if image:  # launcher may exit while the real game keeps running
                _wait_image_gone(image, cancel)
        else:
            if not image:
                sess["state"] = "untracked"
                return
            pid = _wait_image_start(image, cancel)
            if pid is None:
                sess["state"] = "cancelled" if cancel.is_set() else "timeout"
                return
            _wait_game_window(pid, cancel)
            if cancel.is_set():
                sess["state"] = "cancelled"
                return
            sess["state"] = "running"
            minimize()
            _wait_image_gone(image, cancel)
        if cancel.is_set():
            restore()
            sess["state"] = "cancelled"
        else:
            restore()
            sess["state"] = "done"
    except Exception:
        sess["state"] = "error"


def register_launch(proc, image_name: str) -> dict:
    global _launch_session_seq
    with launch_sessions_lock:
        _launch_session_seq += 1
        sess = {"id": f"l{_launch_session_seq}-{int(time.time() * 1000)}",
                "state": "starting", "proc": proc, "image": image_name or "",
                "cancel": threading.Event()}
        if len(launch_sessions) > 100:
            for old_id in [k for k, v in launch_sessions.items() if v["state"] in {"done", "cancelled", "error", "timeout", "untracked"}][:50]:
                launch_sessions.pop(old_id, None)
        launch_sessions[sess["id"]] = sess
    threading.Thread(target=_launch_watch, args=(sess,), daemon=True).start()
    return sess


def save_games():
    scanner.save_json("games.json", [asdict(game) for game in games])


def add_custom_tag(game: scanner.Game, assignment: dict, value: str) -> str:
    tag = str(value or "").strip()
    if not tag:
        raise ValueError("Le nom du tag est obligatoire.")
    assigned = assignment.setdefault("tags", [])
    if not any(str(existing).strip().casefold() == tag.casefold() for existing in assigned):
        assigned.append(tag)
    if not any(str(existing).strip().casefold() == tag.casefold() for existing in game.tags):
        game.tags.append(tag)
    return tag


def remove_custom_tag(game: scanner.Game, assignment: dict, value: str, source_tags: set[str]) -> str:
    tag = str(value or "").strip()
    if not tag:
        raise ValueError("Sélectionne un tag à retirer.")
    assigned = assignment.get("tags", [])
    removed = next((str(existing).strip() for existing in assigned
                    if str(existing).strip().casefold() == tag.casefold()), None)
    if removed is None:
        raise KeyError("Ce tag personnalisé n’est plus associé à ce jeu.")
    assignment["tags"] = [existing for existing in assigned
                          if str(existing).strip().casefold() != tag.casefold()]
    if tag.casefold() not in source_tags:
        game.tags = [existing for existing in game.tags
                     if str(existing).strip().casefold() != tag.casefold()]
    return removed


def public_game(game: scanner.Game) -> dict:
    value = asdict(game)
    value["key"] = game.key
    value["drive"] = game.drive
    value["stats"] = play_stats.get(game.key)
    metacritic = game.metacritic or 0
    metacritic_url = game.metacritic_url or ""
    if game.app_id.isdigit():
        meta = scanner.load_json("metadata.json", {}).get(game.app_id, {})
        metacritic = metacritic or meta.get("metacritic") or 0
        metacritic_url = metacritic_url or meta.get("metacritic_url") or ""
    if not metacritic:
        norm = __import__("re").sub(r"[^a-z0-9]+", "", game.name.casefold())
        found = scanner.load_json("metacritic.json", {}).get(norm, {})
        metacritic = found.get("score") or 0
        metacritic_url = metacritic_url or found.get("url") or ""
    value["metacritic"] = metacritic or None
    value["metacritic_url"] = metacritic_url
    if value["source"] == "Dossier scanné":
        value["source"] = "Crack"
    cover_dir = scanner.app_dir() / "covers"
    art_path = Path(game.art) if game.art else None
    if not art_path or not art_path.is_file():
        identity = game.app_id or __import__("re").sub(r"[^a-zA-Z0-9_-]", "_", game.name)
        cached = cover_dir / f"{identity}.png"
        art_path = cached if cached.is_file() else None
    if not art_path:
        icon_exe = game.icon_exe if game.icon_exe and Path(game.icon_exe).is_file() else (
            game.launch if game.launch and Path(game.launch).is_file() else scanner.first_game_exe(Path(game.path)))
        if icon_exe:
            cover_dir.mkdir(parents=True, exist_ok=True)
            game.icon_exe = icon_exe
            icon_identity = __import__("re").sub(r"[^a-zA-Z0-9_-]", "_", identity)
            icon_path = cover_dir / f"{icon_identity}_exe.png"
            if not icon_path.is_file():
                scanner.extract_exe_icon(icon_exe, icon_path)
            if icon_path.is_file():
                art_path = icon_path
    if not art_path:
        icon_exe = game.icon_exe if game.icon_exe and Path(game.icon_exe).is_file() else (
            game.launch if game.launch and Path(game.launch).is_file() else scanner.first_game_exe(Path(game.path)))
        if icon_exe:
            game.icon_exe = icon_exe
            icon_identity = __import__("re").sub(r"[^a-zA-Z0-9_-]", "_", identity)
            icon_path = cover_dir / f"{icon_identity}_exe.png"
            if not icon_path.is_file():
                scanner.extract_exe_icon(icon_exe, icon_path)
            if icon_path.is_file():
                art_path = icon_path
    if art_path:
        value["image"] = "/covers/" + art_path.name
    elif game.app_id.isdigit():
        metadata = scanner.load_json("metadata.json", {}).get(game.app_id, {})
        value["image"] = metadata.get("art_url") or f"https://cdn.cloudflare.steamstatic.com/steam/apps/{game.app_id}/library_600x900.jpg"
    else:
        value["image"] = ""
    return value


def storage_snapshot() -> list[dict]:
    grouped: dict[str, list[scanner.Game]] = {}
    for game in games:
        grouped.setdefault(game.drive, []).append(game)
    result = []
    for drive, drive_games in sorted(grouped.items()):
        try:
            usage = __import__("shutil").disk_usage(Path(drive + "\\"))
            total, free = usage.total, usage.free
        except OSError:
            total = free = 0
        result.append({"drive": drive, "total": total, "free": free, "used": total - free, "gameSize": sum(g.size for g in drive_games),
                       "games": [{"key": g.key, "name": g.name, "path": g.path, "size": g.size} for g in sorted(drive_games, key=lambda x: x.size, reverse=True)]})
    return result


def powershell_dialog(script: str) -> str:
    """Run a WinForms dialog script through PowerShell STA and return its stdout."""
    if os.name != "nt":
        return ""
    powershell = Path(os.environ.get("WINDIR", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    if not powershell.is_file():
        raise RuntimeError("Windows PowerShell est introuvable pour ouvrir la fenêtre Explorer.")
    encoded = __import__("base64").b64encode(script.encode("utf-16le")).decode("ascii")
    result = subprocess.run(
        [str(powershell), "-NoLogo", "-NoProfile", "-STA", "-EncodedCommand", encoded],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode:
        detail = result.stderr.strip() or result.stdout.strip()
        raise RuntimeError(detail or f"Le sélecteur Explorer s’est fermé avec le code {result.returncode}.")
    return result.stdout.strip()


def choose_location(initial: str = "") -> str:
    """Show Windows' Explorer-backed folder picker without custom COM calls."""
    initial_literal = "'" + initial.replace("'", "''") + "'"
    script = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$picker = New-Object System.Windows.Forms.FolderBrowserDialog; "
        "$owner = New-Object System.Windows.Forms.Form; $owner.TopMost = $true; $owner.ShowInTaskbar = $false; $owner.StartPosition = 'CenterScreen'; $owner.Size = New-Object System.Drawing.Size(1,1); $owner.Show(); $owner.Activate(); $owner.BringToFront(); "
        "$picker.Description = 'Choisir un dossier de jeux'; "
        "$picker.ShowNewFolderButton = $false; $picker.AutoUpgradeEnabled = $true; "
        f"$picker.SelectedPath = {initial_literal}; "
        "if ($picker.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { "
        "[Console]::Write($picker.SelectedPath) }; $picker.Dispose(); $owner.Dispose()"
    )
    return powershell_dialog(script)


def choose_file(initial: str = "") -> str:
    """Show Windows' file picker filtered to executables and shortcuts."""
    head = initial.split(None, 1)[0].strip('"') if initial.split() else ""
    file_name = Path(head).name if head else ""
    initial_literal = "'" + file_name.replace("'", "''") + "'"
    script = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$dialog = New-Object System.Windows.Forms.OpenFileDialog; "
        "$owner = New-Object System.Windows.Forms.Form; $owner.TopMost = $true; $owner.ShowInTaskbar = $false; $owner.StartPosition = 'CenterScreen'; $owner.Size = New-Object System.Drawing.Size(1,1); $owner.Show(); $owner.Activate(); $owner.BringToFront(); "
        "$dialog.Title = 'Choisir un jeu'; "
        "$dialog.Filter = 'Jeux (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|Tous les fichiers (*.*)|*.*'; "
        "$dialog.CheckFileExists = $true; $dialog.Multiselect = $false; "
        f"$dialog.FileName = {initial_literal}; "
        "if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { "
        "[Console]::Write($dialog.FileName) }; $dialog.Dispose(); $owner.Dispose()"
    )
    return powershell_dialog(script)


def parse_manual_path(raw: str) -> tuple[Path, str]:
    """Accept a folder, a file, or a command line like '"C:\\Game\\game.exe" --play arg'."""
    text = raw.strip()
    if text.startswith('"'):
        end = text.find('"', 1)
        if end > 1:
            candidate = Path(os.path.expandvars(text[1:end]))
            rest = text[end + 1:].strip()
            if candidate.exists() or rest:
                return candidate, rest
    whole = Path(os.path.expandvars(text))
    if whole.exists():
        return whole, ""
    parts = text.split(None, 1)
    if parts:
        candidate = Path(os.path.expandvars(parts[0].strip('"')))
        if candidate.exists():
            return candidate, parts[1] if len(parts) > 1 else ""
    return Path(os.path.expandvars(text)), ""


def launch_application_window(url: str) -> None:
    """Open the library as a visible standalone browser app window."""
    browser_candidates = [
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]
    browser = next((candidate for candidate in browser_candidates if candidate.is_file()), None)
    if browser:
        try:
            flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
            subprocess.Popen([str(browser), f"--app={url}", "--no-first-run"],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=flags)
            return
        except OSError:
            pass
    webbrowser.open(url, new=1)


def firefox_path() -> Path | None:
    """Locate firefox.exe via the App Paths registry or common install folders."""
    candidates: list[Path] = []
    if os.name == "nt":
        try:
            import winreg
            for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                for key_path in (r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe",
                                 r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe"):
                    try:
                        with winreg.OpenKey(hive, key_path) as key:
                            candidates.append(Path(winreg.QueryValueEx(key, "")[0]))
                    except OSError:
                        pass
        except ImportError:
            pass
        for base in (os.environ.get("PROGRAMFILES", r"C:\Program Files"),
                     os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"),
                     os.environ.get("LOCALAPPDATA", "")):
            candidates.append(Path(base) / "Mozilla Firefox" / "firefox.exe")
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    import shutil
    found = shutil.which("firefox") or shutil.which("firefox.exe")
    return Path(found) if found else None


def launch_in_firefox(url: str) -> bool:
    firefox = firefox_path()
    if not firefox:
        return False
    try:
        flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        subprocess.Popen([str(firefox), "--new-window", url],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=flags)
        return True
    except OSError:
        return False


def start_tray(url: str) -> None:
    global tray_icon
    if pystray is None:
        return
    try:
        from PIL import Image
        icon_path = WEB_ROOT / "icon.png"
        tray_image = Image.open(icon_path).convert("RGBA")
        def open_app(_icon=None, _item=None):
            launch_application_window(url)
        def quit_app(_icon=None, _item=None):
            if tray_icon: tray_icon.stop()
            threading.Thread(target=server_instance.shutdown, daemon=True).start()
            threading.Timer(0.2, close_gamefinder_window).start()
        tray_icon = pystray.Icon("GameFinder", tray_image, "GameFinder", menu=pystray.Menu(
            pystray.MenuItem("Ouvrir", open_app, default=True), pystray.MenuItem("Quitter", quit_app)))
        def run_tray():
            try:
                tray_icon.run()
            except Exception:
                pass
        threading.Thread(target=run_tray, daemon=True).start()
    except Exception:
        tray_icon = None


def gamefinder_windows() -> list[int]:
    if os.name != "nt":
        return []
    user32 = ctypes.windll.user32
    found: list[int] = []
    enum_callback = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    user32.GetWindowTextLengthW.argtypes = [ctypes.c_void_p]
    user32.GetWindowTextLengthW.restype = ctypes.c_int
    user32.GetWindowTextW.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_wchar), ctypes.c_int]
    user32.GetWindowTextW.restype = ctypes.c_int
    user32.EnumWindows.argtypes = [enum_callback, ctypes.c_void_p]
    user32.EnumWindows.restype = ctypes.c_bool

    def inspect(hwnd, _extra):
        length = user32.GetWindowTextLengthW(hwnd)
        if not length:
            return True
        title = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, title, len(title))
        if title.value.strip().casefold().startswith("gamefinder"):
            found.append(int(hwnd))
        return True

    user32.EnumWindows(enum_callback(inspect), 0)
    return found


def close_gamefinder_window() -> None:
    user32 = ctypes.windll.user32
    user32.PostMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
    user32.PostMessageW.restype = ctypes.c_bool
    for hwnd in gamefinder_windows():
        user32.PostMessageW(hwnd, 0x0010, 0, 0)  # WM_CLOSE


def scan_worker():
    global games
    if not scan_lock.acquire(blocking=False):
        return
    try:
        with settings_lock:
            roots = [Path(p) for p in settings.get("locations", [])]
        scan_status.update(running=True, finished=False, progress="Lecture des lanceurs et emplacements…", found=0, error="")

        def progress(message):
            scan_status["progress"] = message

        found = scanner.steam_games() + scanner.epic_games() + scanner.registry_games() + scanner.scan_known_install_paths()
        found.extend(scanner.scan_locations(roots, progress))
        unique = {}
        for game in found:
            key = game.key
            if key not in unique or (not unique[key].uninstall and game.uninstall):
                unique[key] = game

        ignored_keys = {x.get("key") if isinstance(x, dict) else x for x in settings.get("ignored", [])}
        unique = {k:g for k,g in unique.items() if k not in ignored_keys and str(Path(g.path).resolve()).casefold() not in ignored_keys}

        fresh = []
        for index, game in enumerate(unique.values(), 1):
            scan_status["progress"] = f"Taille et informations : {game.name} ({index}/{len(unique)})"
            game.size = scanner.cached_folder_size(Path(game.path))
            game.icon_exe = game.icon_exe if game.icon_exe and Path(game.icon_exe).is_file() else (
                game.launch if game.launch and Path(game.launch).is_file() else scanner.first_game_exe(Path(game.path)))
            if not game.app_id:
                game.app_id = scanner.find_store_id(game.name)
                if game.app_id:
                    game.store_url = f"https://store.steampowered.com/app/{game.app_id}/"
            if game.app_id:
                metadata = scanner.steam_metadata(game)
                if metadata.get("type") and metadata["type"] != "game":
                    continue
                game.tags = metadata.get("tags", [])
                game.genres = metadata.get("genres", [])
                game.controller_support = scanner.controller_support(metadata.get("categories", []))
                game.developer = metadata.get("developer", "")
                game.description = metadata.get("description", "")
                game.store_url = metadata.get("store_url") or game.store_url
                game.metacritic = metadata.get("metacritic") or 0
                game.metacritic_url = metadata.get("metacritic_url") or ""
                game.art = scanner.get_art(game, metadata)
            if not game.art:
                game.art = scanner.get_art(game, {})
            if not game.metacritic:
                found = scanner.metacritic_lookup(game.name)
                if found.get("score"):
                    game.metacritic = found["score"]
                    game.metacritic_url = found.get("url", "")
            assignment = settings.get("assignments", {}).get(game.key, {})
            game.tags = list(dict.fromkeys(game.tags + assignment.get("tags", [])))
            fresh.append(game)
            scan_status["found"] = len(fresh)
            with settings_lock:
                games = list(fresh)
                save_games()
        with settings_lock:
            games = fresh
            save_games()
            settings["last_scan"] = time.strftime("%d/%m/%Y à %H:%M")
            scanner.save_json("settings.json", settings)
        scan_status.update(running=False, finished=True, found=len(fresh), progress=f"Scan terminé · {len(fresh)} jeux", error="")
    except Exception as exc:
        scan_status.update(running=False, finished=True, error=str(exc), progress="Le scan a rencontré une erreur")
    finally:
        scan_lock.release()


def json_body(handler: BaseHTTPRequestHandler) -> dict:
    length = min(int(handler.headers.get("Content-Length", "0")), 1_000_000)
    return json.loads(handler.rfile.read(length) or b"{}")


class Handler(BaseHTTPRequestHandler):
    server_version = "GameFinder/2.0"

    def log_message(self, _format, *_args):
        return

    def send_bytes(self, data: bytes, content_type: str, status=200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, value, status=200):
        self.send_bytes(json.dumps(value, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8", status)

    def authorized(self) -> bool:
        return self.headers.get("X-GameFinder-Token", "") == token

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/update/check":
            if not self.authorized():
                return self.send_json({"error": "unauthorized"}, 403)
            try:
                release = latest_github_release()
                release["available"] = version_tuple(release["version"]) > version_tuple(APP_VERSION)
                release["automatic"] = bool(release["available"] and release.get("asset") and release["frozen"] and os.name == "nt")
                self.send_json(release)
            except Exception as exc:
                self.send_json({"error": f"Vérification GitHub impossible : {exc}"}, 502)
            return
        if parsed.path == "/api/state":
            if not self.authorized():
                return self.send_json({"error": "unauthorized"}, 403)
            with settings_lock:
                self.send_json({"settings": settings, "games": [public_game(g) for g in games], "scan": scan_status, "storage": storage_snapshot(), "version": APP_VERSION})
            return
        if parsed.path == "/api/launch/status":
            if not self.authorized():
                return self.send_json({"error": "unauthorized"}, 403)
            sid = parse_qs(parsed.query).get("id", [""])[0]
            with launch_sessions_lock:
                sess = launch_sessions.get(sid)
                state = sess["state"] if sess else "unknown"
            if state in {"done", "cancelled", "error", "timeout", "untracked"}:
                with launch_sessions_lock:
                    launch_sessions.pop(sid, None)
            self.send_json({"state": state})
            return
        if parsed.path.startswith("/covers/"):
            name = Path(unquote(parsed.path.removeprefix("/covers/"))).name
            candidate = (scanner.app_dir() / "covers" / name).resolve()
            if candidate.parent == (scanner.app_dir() / "covers").resolve() and candidate.is_file() and candidate.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}:
                mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}[candidate.suffix.lower()]
                return self.send_bytes(candidate.read_bytes(), mime)
            return self.send_bytes(b"", "text/plain", 404)
        local = "/index.html" if parsed.path == "/" else parsed.path
        candidate = (WEB_ROOT / unquote(local.lstrip("/"))).resolve()
        if candidate != WEB_ROOT.resolve() and WEB_ROOT.resolve() not in candidate.parents:
            return self.send_bytes(b"Not found", "text/plain", 404)
        if not candidate.is_file():
            return self.send_bytes(b"Not found", "text/plain", 404)
        suffix = candidate.suffix.lower()
        mime = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp"}.get(suffix, "application/octet-stream")
        self.send_bytes(candidate.read_bytes(), mime)

    def do_POST(self):
        if not self.authorized():
            return self.send_json({"error": "unauthorized"}, 403)
        try:
            body = json_body(self)
            path = urlparse(self.path).path
            if path == "/api/update/install":
                try:
                    ok, message = start_exe_update(str(body.get("url", "")))
                except Exception as exc:
                    return self.send_json({"error": f"Mise à jour impossible : {exc}"}, 500)
                if not ok:
                    return self.send_json({"error": message}, 400)
                self.send_json({"ok": True, "message": message})
                if tray_icon:
                    threading.Thread(target=tray_icon.stop, daemon=True).start()
                threading.Timer(0.2, close_gamefinder_window).start()
                threading.Timer(0.7, self.server.shutdown).start()
            elif path == "/api/settings":
                with settings_lock:
                    settings.update(body)
                    scanner.save_json("settings.json", settings)
                    self.send_json({"ok": True, "settings": settings})
            elif path == "/api/ignore":
                key = str(body.get("key", ""))
                game = next((g for g in games if g.key == key), None)
                if not game: return self.send_json({"error": "game not found"}, 404)
                record = {"key": game.key, "name": game.name, "path": game.path}
                with settings_lock:
                    settings.setdefault("ignored", []).append(record)
                    games[:] = [g for g in games if g.key != game.key]
                    scanner.save_json("settings.json", settings); save_games()
                self.send_json({"ok": True, "settings": settings})
            elif path == "/api/ignored/restore":
                key = str(body.get("key", ""))
                with settings_lock:
                    settings["ignored"] = [x for x in settings.get("ignored", []) if (x.get("key") if isinstance(x, dict) else x) != key]
                    scanner.save_json("settings.json", settings)
                self.send_json({"ok": True, "settings": settings})
            elif path == "/api/manual":
                raw = str(body.get("path", "")).strip()
                if not raw:
                    return self.send_json({"error": "Indique un dossier de jeu, un .exe, un raccourci .lnk ou une commande complète."}, 400)
                target, launch_args = parse_manual_path(raw)
                suffix = target.suffix.lower()
                launch = icon_exe = ""
                if target.is_file() and suffix == ".lnk":
                    resolved, shortcut_args = scanner.resolve_shortcut(target)
                    if not resolved:
                        return self.send_json({"error": "Impossible de résoudre ce raccourci .lnk."}, 400)
                    exe = Path(resolved)
                    icon_exe = str(exe)
                    if launch_args:
                        launch, launch_args = str(exe), " ".join(x for x in (shortcut_args, launch_args) if x)
                    else:
                        launch = str(target)
                    folder = exe.parent
                elif target.is_file() and suffix in {".exe", ".bat", ".cmd", ".com"}:
                    launch = str(target)
                    icon_exe = str(target) if suffix == ".exe" else ""
                    folder = target.parent
                elif target.is_dir():
                    folder = target
                    found = scanner.first_game_exe(folder)
                    if found:
                        launch = icon_exe = found
                else:
                    return self.send_json({"error": "Le fichier ou dossier n’existe pas. Exemples : un dossier de jeu, \"C:\\Jeu\\jeu.exe\" ou \"C:\\Jeu\\jeu.exe\" --play arg."}, 400)
                if not folder.is_dir():
                    return self.send_json({"error": "Indique un dossier de jeu ou un fichier exécutable."}, 400)
                game = scanner.Game(str(body.get("name") or folder.name), str(folder), "Ajout manuel", launch=launch, icon_exe=icon_exe, launch_args=launch_args)
                game.size = scanner.cached_folder_size(folder); game.art = scanner.get_art(game, {})
                with settings_lock:
                    games[:] = [g for g in games if g.key != game.key]; games.append(game); save_games()
                self.send_json({"ok": True, "game": public_game(game)})
            elif path == "/api/scan":
                if scan_status["running"]:
                    return self.send_json({"ok": True, "running": True})
                threading.Thread(target=scan_worker, daemon=True).start()
                self.send_json({"ok": True, "running": True}, 202)
            elif path == "/api/browse":
                try:
                    if str(body.get("mode", "")) == "file":
                        selected = choose_file(str(body.get("initial", "")))
                    else:
                        selected = choose_location(str(body.get("initial", "")))
                except Exception as exc:
                    return self.send_json({"error": f"Impossible d’ouvrir le sélecteur : {exc}"}, 500)
                self.send_json({"path": selected})
            elif path == "/api/open-path":
                target = Path(str(body.get("path", ""))).expanduser()
                if not target.exists(): return self.send_json({"error": "Chemin introuvable"}, 404)
                os.startfile(str(target))
                self.send_json({"ok": True})
            elif path == "/api/game":
                game = next((g for g in games if g.key == body.get("key")), None)
                if not game:
                    return self.send_json({"error": "game not found"}, 404)
                action = body.get("action")
                with settings_lock:
                    if action == "favorite":
                        favorites = settings["favorites"]
                        if game.key in favorites: favorites.remove(game.key)
                        else: favorites.append(game.key)
                    elif action == "category":
                        assignment = settings["assignments"].setdefault(game.key, {"tags": []})
                        category = str(body.get("value", "")).strip()
                        if category: assignment["category"] = category
                        else: assignment.pop("category", None)
                    elif action == "categories":
                        assignment = settings["assignments"].setdefault(game.key, {"tags": []})
                        cats = [str(c).strip() for c in (body.get("value") or []) if str(c).strip()]
                        if cats:
                            assignment["categories"] = cats
                            assignment["category"] = cats[0]
                        else:
                            assignment.pop("categories", None)
                            assignment.pop("category", None)
                    elif action == "hidden":
                        hidden = settings.setdefault("hidden", [])
                        if game.key in hidden: hidden.remove(game.key)
                        else: hidden.append(game.key)
                    elif action == "tag_add":
                        assigned = settings["assignments"].setdefault(game.key, {"tags": []})
                        try:
                            add_custom_tag(game, assigned, body.get("value", ""))
                        except ValueError as exc:
                            return self.send_json({"error": str(exc)}, 400)
                    elif action == "tag_remove":
                        assigned = settings["assignments"].get(game.key, {})
                        # Retirer les variantes personnalisées sans toucher aux genres venant des métadonnées.
                        metadata = scanner.load_json("metadata.json", {}).get(game.app_id, {}) if game.app_id else {}
                        source_tags = {str(value).strip().casefold() for value in (metadata.get("tags", []) + metadata.get("genres", []))}
                        try:
                            remove_custom_tag(game, assigned, body.get("value", ""), source_tags)
                        except ValueError as exc:
                            return self.send_json({"error": str(exc)}, 400)
                        except KeyError as exc:
                            return self.send_json({"error": str(exc.args[0])}, 404)
                    elif action == "note":
                        assigned = settings["assignments"].setdefault(game.key, {"tags": []})
                        note = str(body.get("value", "")).strip()
                        if note: assigned["notes"] = note
                        else: assigned.pop("notes", None)
                    scanner.save_json("settings.json", settings)
                    save_games()
                self.send_json({"ok": True, "settings": settings, "game": public_game(game)})
            elif path == "/api/category":
                with settings_lock:
                    action = body.get("action", "add")
                    categories = settings.setdefault("categories", [])
                    if action == "add":
                        name = str(body.get("name", "")).strip()
                        if not name: return self.send_json({"error": "name required"}, 400)
                        if name not in categories: categories.append(name)
                    elif action == "reorder":
                        requested = [str(v) for v in body.get("categories", [])]
                        if set(requested) != set(categories) or len(requested) != len(categories):
                            return self.send_json({"error": "invalid category order"}, 400)
                        settings["categories"] = requested
                    elif action == "rename":
                        old, name = str(body.get("old", "")), str(body.get("name", "")).strip()
                        if old not in categories or not name: return self.send_json({"error": "invalid category"}, 400)
                        if name != old and name in categories: return self.send_json({"error": "Ce nom de catégorie existe déjà."}, 409)
                        settings["categories"][categories.index(old)] = name
                        for assignment in settings.get("assignments", {}).values():
                            if assignment.get("category") == old: assignment["category"] = name
                            cats = assignment.get("categories")
                            if isinstance(cats, list) and old in cats:
                                assignment["categories"] = [name if c == old else c for c in cats]
                    elif action == "delete":
                        name = str(body.get("name", ""))
                        if name in categories: categories.remove(name)
                        for assignment in settings.get("assignments", {}).values():
                            if assignment.get("category") == name: assignment.pop("category", None)
                            cats = assignment.get("categories")
                            if isinstance(cats, list) and name in cats:
                                remaining = [c for c in cats if c != name]
                                if remaining: assignment["categories"] = remaining
                                else: assignment.pop("categories", None)
                    else:
                        return self.send_json({"error": "unknown category action"}, 400)
                    scanner.save_json("settings.json", settings)
                self.send_json({"ok": True, "settings": settings})
            elif path == "/api/filter":
                with settings_lock:
                    name, tag = str(body.get("name", "")).strip(), str(body.get("tag", "")).strip()
                    if not name or not tag: return self.send_json({"error": "name and tag required"}, 400)
                    settings["filters"].append({"name": name, "tag": tag})
                    scanner.save_json("settings.json", settings)
                self.send_json({"ok": True, "settings": settings})
            elif path == "/api/action":
                game = next((g for g in games if g.key == body.get("key")), None)
                if not game: return self.send_json({"error": "game not found"}, 404)
                action = body.get("action")
                if action == "open":
                    os.startfile(game.path)
                elif action == "launch":
                    proc = None
                    started = time.time()
                    launch_image = ""
                    if game.source == "Steam" and game.app_id:
                        os.startfile(f"steam://rungameid/{game.app_id}")
                        if game.launch and Path(game.launch).is_file(): launch_image = Path(game.launch).name
                        else:
                            _exe = scanner.first_game_exe(Path(game.path))
                            if _exe: launch_image = Path(_exe).name
                    elif game.launch and Path(game.launch).is_file():
                        launch_image = Path(game.launch).name
                        launch_args = str(getattr(game, "launch_args", "") or "").strip()
                        if launch_args:
                            proc = subprocess.Popen(f'"{game.launch}" {launch_args}', shell=True)
                        else:
                            proc = subprocess.Popen([game.launch])
                    else:
                        exe = scanner.first_game_exe(Path(game.path))
                        if exe:
                            proc = subprocess.Popen([str(exe)])
                            launch_image = Path(exe).name
                        else: return self.send_json({"error": "Aucun exécutable trouvé"}, 400)
                    if proc is not None: track_play_time(game.key, proc, started)
                    launch_session = register_launch(proc, launch_image)
                elif action == "uninstall":
                    if not game.uninstall: return self.send_json({"error": "Aucun désinstalleur enregistré"}, 400)
                    if game.uninstall.startswith(("steam://", "com.epicgames.launcher://")): os.startfile(game.uninstall)
                    else: subprocess.Popen(game.uninstall, shell=True)
                elif action == "delete":
                    import shutil
                    shutil.rmtree(game.path)
                    with settings_lock:
                        games[:] = [g for g in games if g.key != game.key]
                        save_games()
                else: return self.send_json({"error": "action inconnue"}, 400)
                if action == "launch":
                    entry = play_stats.setdefault(game.key, {"launches": 0})
                    entry["launches"] = int(entry.get("launches", 0)) + 1
                    entry["last_played"] = time.strftime("%Y-%m-%d %H:%M")
                    scanner.save_json("stats.json", play_stats)
                payload = {"ok": True}
                if action == "launch":
                    payload["launch"] = {"id": launch_session["id"],
                                         "tracked": bool(launch_session.get("proc") is not None or launch_session.get("image"))}
                self.send_json(payload)
            elif path == "/api/launch/cancel":
                sid = str(body.get("id") or "")
                with launch_sessions_lock:
                    sess = launch_sessions.get(sid)
                if sess: sess["cancel"].set()
                self.send_json({"ok": True})
            elif path == "/api/open-firefox":
                if not app_url or not launch_in_firefox(app_url):
                    return self.send_json({"error": "Firefox est introuvable sur cet ordinateur."}, 404)
                self.send_json({"ok": True})
            elif path == "/api/quit":
                self.send_json({"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                threading.Timer(0.2, close_gamefinder_window).start()
            else:
                self.send_json({"error": "not found"}, 404)
        except Exception as exc:
            self.send_json({"error": str(exc)}, 500)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "null")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-GameFinder-Token")
        self.end_headers()


_instance_mutex = None


def _pid_alive(pid: int) -> bool:
    if os.name != "nt" or not pid:
        return False
    handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, int(pid))  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return False
    ctypes.windll.kernel32.CloseHandle(handle)
    return True


def _live_session() -> dict:
    """Return {pid,url,version} of the running instance, or {} if none/stale."""
    try:
        data = scanner.load_json("server-session.json", {})
    except Exception:
        return {}
    if not isinstance(data, dict):
        return {}
    try:
        pid = int(data.get("pid") or 0)
    except (TypeError, ValueError):
        pid = 0
    if pid and _pid_alive(pid):
        return {"pid": pid, "url": str(data.get("url") or ""), "version": data.get("version")}
    return {}


def _request_existing_quit(url: str) -> None:
    try:
        parsed = urlparse(url)
        token_value = parse_qs(parsed.query).get("token", [""])[0]
        req = urllib.request.Request(
            f"{parsed.scheme}://{parsed.netloc}/api/quit",
            data=b"{}", method="POST",
            headers={"Content-Type": "application/json", "X-GameFinder-Token": token_value})
        urllib.request.urlopen(req, timeout=3)
    except Exception:
        pass


def _try_create_instance_mutex():
    """Create the named mutex; returns (handle, is_new)."""
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    handle = k32.CreateMutexW(None, False, "Global\\GameFinder.SingleInstance")
    if not handle:
        return None, True
    is_new = ctypes.get_last_error() != 183  # ERROR_ALREADY_EXISTS
    return handle, is_new


def _gate_log(message: str) -> None:
    try:
        log_file = Path(tempfile.gettempdir()) / "GameFinder-update.log"
        with log_file.open("a", encoding="utf-8") as fh:
            fh.write(f"gate {time.strftime('%H:%M:%S')} {message}\n")
    except Exception:
        pass


def _acquire_single_instance() -> bool:
    """Keep exactly one GameFinder instance. Prefers the newest version:
    same/newer running instance → this process exits; older → it is replaced."""
    global _instance_mutex
    if os.name != "nt":
        return True
    handle, is_new = _try_create_instance_mutex()
    if handle is None:
        _gate_log("mutex unavailable — continuing")
        return True
    if is_new:
        _instance_mutex = handle
        _gate_log("acquired — first instance")
        return True
    ctypes.windll.kernel32.CloseHandle(handle)
    info = _live_session()
    _gate_log(f"instance exists: {info}")
    if info and version_tuple(str(info.get("version") or "0")) >= version_tuple(APP_VERSION):
        _gate_log(f"existing version >= {APP_VERSION} — exiting")
        return False
    if info:
        _request_existing_quit(info["url"])
        _gate_log(f"requested quit of pid {info['pid']} (older version)")
        deadline = time.time() + 12
        while time.time() < deadline:
            time.sleep(0.3)
            handle, is_new = _try_create_instance_mutex()
            if handle is not None:
                if is_new:
                    _instance_mutex = handle
                    _gate_log("old instance gone — acquired")
                    return True
                ctypes.windll.kernel32.CloseHandle(handle)
        # Graceful quit failed — force the older instance out, then retry once.
        _gate_log("graceful quit timed out — force killing")
        try:
            k32 = ctypes.windll.kernel32
            proc = k32.OpenProcess(0x0001, False, int(info["pid"]))  # PROCESS_TERMINATE
            if proc:
                k32.TerminateProcess(proc, 1)
                k32.CloseHandle(proc)
        except Exception:
            pass
        time.sleep(1.0)
        handle, is_new = _try_create_instance_mutex()
        if handle is not None:
            if is_new:
                _instance_mutex = handle
                _gate_log("acquired after force kill")
                return True
            ctypes.windll.kernel32.CloseHandle(handle)
    _gate_log("giving up — exiting")
    return False


def serve():
    global server_instance, app_url
    if not _acquire_single_instance():
        return
    # We are the only instance: any existing "GameFinder" window is stale
    # (leftover from a killed/crashed instance) — close it before opening ours.
    close_gamefinder_window()
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server_instance = server
    server.daemon_threads = True
    port = server.server_address[1]
    url = f"http://127.0.0.1:{port}/?token={token}"
    app_url = url
    try:
        scanner.save_json("server-session.json", {"url": url, "pid": os.getpid(), "version": APP_VERSION})
    except OSError:
        pass
    threading.Timer(0.7, lambda: launch_application_window(url)).start()
    start_tray(url)
    try:
        server.serve_forever(poll_interval=0.25)
    finally:
        server.server_close()


if __name__ == "__main__":
    serve()
