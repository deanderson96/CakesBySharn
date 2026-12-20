"""Compatibility entry point for older workflows. Never POST synthetic leads to production."""
from pathlib import Path
from subprocess import run

run(['node', '--test', 'tests/handlers.test.mjs'], check=True, cwd=Path(__file__).resolve().parents[1])
