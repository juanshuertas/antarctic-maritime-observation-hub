"""Set up independent OLEA research environments outside the application."""
import argparse
from pathlib import Path
import subprocess
import sys

SOURCES = (
    ("ai4er-cdt/SeaIceExtent", "7566d44167477c1febeb78e1a2ca811c812b9c64"),
    ("mercator-ocean/oceanbench", "7923d7986b03ccc0918675ed32585bb4cbd5d93a"),
    ("alan-turing-institute/cryocast", "9c4dc160c5bac5fcc024feccbdfc7601dcb68b43"),
    ("NVIDIA/earth2studio", "15bfe757e674b3535efac4ac6baecb92a90cf81b"),
    ("microsoft/aurora", "67759102488dc8159b594269d49a065e2f01f1c4"),
    ("torchgeo/terratorch", "be6a7118669c9c5c6ef9634cd393b0d0bdcfba3e"),
    ("icesat2py/icepyx", "9846370b3003843a120144e060cc5ca3fca7d24e"),
)
PILOT = ("numpy==1.26.4", "netCDF4==1.7.5.1.post1")
RESEARCH = ("hyp3-sdk==7.7.8", "copernicusmarine==2.3.0")


def run(*command):
    return subprocess.check_output(command, text=True).strip()


def install(environment, *packages):
    executable = environment / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    if not executable.exists():
        run("uv", "venv", "--python", "3.12", str(environment))
    run("uv", "pip", "install", "--python", str(executable), *packages)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tools-dir", required=True, type=Path)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--pilot-only", action="store_true", help="Install only the spatial pilot dependencies")
    modes.add_argument("--install-models", action="store_true",
                        help="Also install each optional Python model in its own environment")
    args = parser.parse_args()
    root = args.tools_dir.resolve()
    repo = Path(__file__).resolve().parents[1]
    if root.is_relative_to(repo):
        parser.error("--tools-dir must be outside the OLEA checkout")
    root.mkdir(parents=True, exist_ok=True)
    if args.pilot_only:
        install(root / "venv-pilot", *PILOT)
        return
    install(root / "venv-pilot", *PILOT, *RESEARCH)
    failed = []
    for repo, revision in SOURCES:
        name = repo.split("/")[-1]
        checkout = root / name
        try:
            if not checkout.exists():
                run("git", "clone", "--depth", "1", f"--revision={revision}",
                    f"https://github.com/{repo}.git", str(checkout))
            if run("git", "-C", str(checkout), "rev-parse", "HEAD") != revision:
                raise ValueError(f"{checkout} points to a different revision")
            if name == "oceanbench" or (args.install_models and name != "SeaIceExtent"):
                # icepyx derives its package version from the reachable Git tags.
                if name == "icepyx" and run("git", "-C", str(checkout), "rev-parse",
                                           "--is-shallow-repository") == "true":
                    run("git", "-C", str(checkout), "fetch", "--unshallow", "--tags", "origin")
                install(root / f"venv-{name}", str(checkout))
            print(f"{repo} @ {revision}", flush=True)
        except (ValueError, subprocess.CalledProcessError) as error:
            failed.append(name)
            print(error, file=sys.stderr)
    if failed:
        raise SystemExit("Incomplete setup: " + ", ".join(failed))


if __name__ == "__main__":
    main()
