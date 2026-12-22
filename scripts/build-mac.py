"""Package the local Electron runtime and the built Vite assets for macOS."""
import json
import plistlib
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
release = root / "release"
release.mkdir(exist_ok=True)
with TemporaryDirectory(dir=release) as temp:
    bundle = Path(temp) / "Echo.app"
    subprocess.run(["ditto", root / "node_modules/electron/dist/Electron.app", bundle], check=True)
    contents = bundle / "Contents"
    resources = contents / "Resources"
    (resources / "default_app.asar").unlink(missing_ok=True)
    app = resources / "app"
    app.mkdir()
    shutil.copy2(root / "package.json", app)
    shutil.copytree(root / "electron", app / "electron")
    shutil.copytree(root / "frontend/dist", app / "frontend/dist")
    info = contents / "Info.plist"
    metadata = plistlib.loads(info.read_bytes())
    version = json.loads((app / "package.json").read_text())["version"]
    (contents / "MacOS" / metadata["CFBundleExecutable"]).rename(contents / "MacOS/Echo")
    metadata.update(
        CFBundleExecutable="Echo",
        CFBundleName="Echo", CFBundleDisplayName="Echo",
        CFBundleIdentifier="local.echo.assistant",
        CFBundleShortVersionString=version, CFBundleVersion=version,
        NSMicrophoneUsageDescription="Echo использует микрофон для голосовых команд и пульсации сферы.",
        NSCameraUsageDescription="Echo отслеживает расстояние между руками для изменения размера сферы.",
        NSSpeechRecognitionUsageDescription="Echo распознаёт голосовые команды.",
    )
    info.write_bytes(plistlib.dumps(metadata))
    subprocess.run(["codesign", "--force", "--deep", "--sign", "-", bundle], check=True)
    subprocess.run(["codesign", "--verify", "--deep", "--strict", bundle], check=True)
    output = release / bundle.name
    if output.exists():
        output.rename(Path(temp) / "previous.app")
    bundle.rename(output)
    print(output)
