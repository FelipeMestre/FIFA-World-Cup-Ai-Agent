"""Two dependency manifests must agree. Vercel's Python builder installs from
`pyproject.toml` whenever one exists and never reads `requirements.txt`, while
the Dockerfiles (docker-compose, Render) install from `requirements.txt`. The
runtime pins in `[project].dependencies` must therefore be exactly the
`requirements.txt` pins minus the dev-only tooling `Dockerfile.prod` strips.
"""

import re
import tomllib
from pathlib import Path

_BACKEND_ROOT = Path(__file__).resolve().parents[2]
# Same list `Dockerfile.prod` filters out of the production image.
_DEV_ONLY_PACKAGES = {"pytest", "pytest-asyncio", "ruff", "iniconfig", "pluggy"}


def _normalized(requirement: str) -> str:
    name, _, version = requirement.strip().partition("==")
    return f"{re.sub(r'[-_.]+', '-', name).lower()}=={version}"


def test_pyproject_dependencies_match_requirements_runtime_pins() -> None:
    requirements = {
        _normalized(line)
        for line in (_BACKEND_ROOT / "requirements.txt").read_text().splitlines()
        if line.strip() and not line.startswith("#")
    }
    runtime_requirements = {
        requirement
        for requirement in requirements
        if requirement.split("==")[0] not in _DEV_ONLY_PACKAGES
    }
    pyproject = tomllib.loads((_BACKEND_ROOT / "pyproject.toml").read_text())

    declared = {_normalized(dep) for dep in pyproject["project"]["dependencies"]}

    assert declared == runtime_requirements
