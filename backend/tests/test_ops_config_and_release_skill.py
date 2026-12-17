import json
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_ecosystem_config_defines_family_time_prod_on_port_8100() -> None:
    config_path = REPO_ROOT / "ecosystem.config.js"
    assert config_path.is_file(), "ecosystem.config.js must exist at repository root"

    result = subprocess.run(
        ["node", "-e", "console.log(JSON.stringify(require('./ecosystem.config.js')))"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    config = json.loads(result.stdout)
    apps = {app["name"]: app for app in config["apps"]}

    assert "family-time-prod" in apps
    prod_app = apps["family-time-prod"]
    assert prod_app["env"]["APP_ENV"] == "production"
    assert str(prod_app["env"]["PORT"]) == "8100"
    assert "8000" not in json.dumps(prod_app)
    assert "5173" not in json.dumps(prod_app)
    assert "family-time-gh-runner" in apps


def test_github_actions_deploy_workflow_gates_pm2_reload_on_full_stack_tests() -> None:
    workflow_path = REPO_ROOT / ".github" / "workflows" / "deploy.yml"
    assert workflow_path.is_file(), ".github/workflows/deploy.yml must exist"

    content = workflow_path.read_text(encoding="utf-8")
    assert "\t" not in content, "YAML files must not contain tab characters"

    for required in (
        "master",
        "group: family-time-production-deploy",
        "cancel-in-progress: true",
        "self-hosted",
        "family-time-gh-runner",
        "git reset --hard origin/master",
        "uv sync",
        "pnpm install",
        "pnpm build",
        "pnpm test",
        "uv run pytest",
        "pm2 startOrReload ecosystem.config.js --only family-time-prod",
        "/api/health",
        "tailscale funnel status",
    ):
        assert required in content, f"Missing '{required}' in deploy.yml"

    build_idx = content.index("pnpm build")
    fe_test_idx = content.index("pnpm test")
    be_test_idx = content.index("uv run pytest")
    pm2_idx = content.index("pm2 startOrReload ecosystem.config.js --only family-time-prod")
    health_idx = content.index("/api/health")
    tailscale_idx = content.index("tailscale funnel status")

    assert build_idx < pm2_idx
    assert fe_test_idx < pm2_idx
    assert be_test_idx < pm2_idx
    assert pm2_idx < health_idx
    assert pm2_idx < tailscale_idx


def test_env_example_documents_all_settings_env_vars() -> None:
    from app.config import Settings

    env_example_path = REPO_ROOT / ".env.example"
    assert env_example_path.is_file(), ".env.example must exist"

    lines = env_example_path.read_text(encoding="utf-8").splitlines()
    defined_keys = {
        line.split("=", 1)[0].strip()
        for line in lines
        if line.strip() and not line.lstrip().startswith("#") and "=" in line
    }

    expected_keys = {field_name.upper() for field_name in Settings.model_fields}
    missing = expected_keys - defined_keys
    assert not missing, f".env.example is missing settings keys: {sorted(missing)}"


def test_release_familytime_skill_defines_6_steps_for_master_branch() -> None:
    skill_path = REPO_ROOT / ".agents" / "skills" / "release-familytime" / "SKILL.md"
    assert skill_path.is_file(), ".agents/skills/release-familytime/SKILL.md must exist"

    content = skill_path.read_text(encoding="utf-8")
    assert "name: release-familytime" in content
    assert "master" in content
    assert "origin main" not in content

    for required in (
        "1단계",
        "2단계",
        "3단계",
        "4단계",
        "5단계",
        "6단계",
        "git status --porcelain",
        ".backlog/done/",
        "CHANGELOG.md",
        "backend/pyproject.toml",
        "frontend/package.json",
        "uv run pytest",
        "pnpm build",
        "pnpm test",
        "release: vX.Y.Z",
        "git tag",
        "git push origin master",
    ):
        assert required in content, f"Missing '{required}' in release-familytime SKILL.md"
