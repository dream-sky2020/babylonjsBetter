"""Use the same TypeScript map validation as the editor and Node API."""

import json
from pathlib import Path
import shutil
import subprocess

_VALIDATOR = Path(__file__).resolve().parents[1] / 'nodejs' / 'validation' / 'validateDungeonMaps.mjs'


def validate_dungeon_map_preset_payload(payload):
    """Run once per request, including when saving a library of several maps."""
    node = shutil.which('node')
    if not node:
        return ['地图校验需要 Node.js 22.18+，请检查服务的 PATH。']
    try:
        result = subprocess.run(
            [node, '--experimental-strip-types', str(_VALIDATOR)],
            input=json.dumps(payload, ensure_ascii=True, allow_nan=False),
            capture_output=True, encoding='utf-8', timeout=30, check=True,
        )
        errors = json.loads(result.stdout)
        if isinstance(errors, list) and all(isinstance(error, str) for error in errors):
            return errors
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        return [f'地图校验未完成，请检查 Node.js 版本及校验脚本。{type(exc).__name__}']
    return ['地图校验返回了无效结果。']
