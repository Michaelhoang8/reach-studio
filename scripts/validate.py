"""Execute local/CI checks and retain logs bound to normalized reviewed source bytes."""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "evidence" / "checks"


def source_hashes():
    paths = set()
    for pattern in (
        "*.js",
        "*.py",
        "*.html",
        "*.css",
        "package*.json",
        "tests/*.js",
        "tests/*.py",
        "scripts/*.py",
        "scripts/*.mjs",
        "scripts/*.js",
        "legacy/*",
        "pen/*.*",
        "pen/page/*.*",
        "vendor/*.js",
        ".github/workflows/*.yml",
    ):
        paths.update(path for path in ROOT.glob(pattern) if path.is_file())
    return {
        path.relative_to(ROOT).as_posix(): hashlib.sha256(
            path.read_bytes().replace(b"\r\n", b"\n")
        ).hexdigest()
        for path in sorted(paths)
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    before = source_hashes()
    npm = "npm.cmd" if os.name == "nt" else "npm"
    commands = [
        ("node-tests", ["node", "--test"]),
        ("syntax", [npm, "run", "check"]),
        ("fixture", ["node", "scripts/reference-fixture.mjs"]),
        ("independent-reference", [sys.executable, "scripts/verify_reference.py"]),
        (
            "python-tests",
            [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"],
        ),
    ]
    results = []
    environment = dict(os.environ, PYTHONUTF8="1", NO_COLOR="1")
    for name, command in commands:
        try:
            completed = subprocess.run(
                command,
                cwd=ROOT,
                env=environment,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                timeout=180,
                check=False,
            )
            output, code = completed.stdout, completed.returncode
        except subprocess.TimeoutExpired as error:
            output = (
                error.stdout or b""
            ) + b"\nValidation command exceeded 180 seconds.\n"
            code = 124
        log = OUT / f"{name}.log"
        log.write_text(
            output.decode("utf-8", errors="replace").replace("\r\n", "\n"),
            encoding="utf-8",
            newline="\n",
        )
        results.append(
            {
                "command": [
                    "python" if value == sys.executable else value for value in command
                ],
                "exit_code": code,
                "log": log.relative_to(ROOT).as_posix(),
                "log_sha256": hashlib.sha256(log.read_bytes()).hexdigest(),
            }
        )
        # Do not silently verify a stale fixture after a generation failure.
        if code:
            break
    stable = before == source_hashes()
    success = (
        stable
        and len(results) == len(commands)
        and all(row["exit_code"] == 0 for row in results)
    )
    report = {
        "executed_at_utc": datetime.now(timezone.utc).isoformat(),
        "platform": platform.system(),
        "python": platform.python_version(),
        "status": "passed" if success else "failed",
        "commands": results,
        "source_stable_during_checks": stable,
        "source_sha256": before,
        "source_hash_policy": "UTF-8 source bytes normalized from CRLF to LF",
        "browser_scope": "Separate actual browser review; this script does not execute browser interactions.",
    }
    (OUT / "report.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(
        json.dumps(
            {
                "status": report["status"],
                "commands": len(results),
                "source_stable": stable,
            }
        )
    )
    return 0 if success else 1


if __name__ == "__main__":
    raise SystemExit(main())
