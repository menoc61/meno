"""Package the source handoff without local credentials or build caches."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import zipfile

root = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', nargs='?', default='../meno-complete.zip', type=Path)
parser.add_argument('--include-dist', action='store_true', help='Include a built studio and landing site')
args = parser.parse_args()
out = args.output.resolve()

if args.include_dist and not all(
    (root / 'dist' / entry).is_file() for entry in ('index.html', 'studio/index.html', 'landing/faq/index.html')
):
    parser.error('--include-dist requires a completed npm run build')
directories = {
    '.agents', 'admin', 'backend', 'native', 'docs', 'deployment',
    'scripts', 'tests', 'web', '.github', '.sqlx',
}
if args.include_dist:
    directories.add('dist')
root_files = {'Cargo.toml', 'Cargo.lock', 'package.json', 'package-lock.json', 'README.md',
              'DEMARRER.md', 'LICENSE.md', 'THIRD_PARTY_NOTICES.md', 'compose.yaml',
              'compose.data.yaml', '.env.example', '.gitignore', '.dockerignore',
              'components.json', 'vite.config.ts', 'tsconfig.json', 'playwright.config.ts',
              'skills-lock.json'}
excluded = {'node_modules', '.git', '.next', 'target', '.local', 'work', 'test-results',
            'playwright-report', '__pycache__', 'legacy-tests'}
if not args.include_dist:
    excluded.add('dist')
files = []
for filename in root_files:
    path = root / filename
    if path.is_file() and not path.is_symlink() and path != out:
        files.append((path, Path(filename)))

for directory in directories:
    start = root / directory
    if start.is_symlink():
        continue
    for folder, subdirectories, filenames in os.walk(start):
        subdirectories[:] = [
            name for name in subdirectories
            if name not in excluded and Path(folder) / name != root / 'native' / 'tauri-app' / 'gen' / 'schemas'
        ]
        for filename in filenames:
            path = Path(folder) / filename
            if path.is_symlink() or path == out:
                continue
            if path.suffix.lower() in {'.zip', '.tar', '.gz', '.pfx', '.p12', '.pem', '.key', '.tsbuildinfo', '.sqlite', '.sqlite3'}:
                continue
            if '.db' in filename or (filename.startswith('.env') and filename != '.env.example'):
                continue
            if filename == 'release-config.json':
                continue
            files.append((path, path.relative_to(root)))

out.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for path, rel in sorted(files):
        archive.write(path, 'meno/' + rel.as_posix())
with zipfile.ZipFile(out) as archive:
    assert archive.testzip() is None
    names = archive.namelist()
    required = [
        'meno/admin/package.json',
        'meno/backend/Cargo.toml',
        'meno/backend/shared/Cargo.toml',
        'meno/native/tauri-app/Cargo.toml',
        'meno/native/crates/core/Cargo.toml',
        'meno/web/first-look/package.json',
        'meno/compose.yaml',
        'meno/DEMARRER.md',
        'meno/docs/PRODUCTION-READINESS.md',
    ]
    for required_path in required:
        assert required_path in names, required_path
    assert not any('/node_modules/' in name or '/.local/' in name or '/.git/' in name for name in names)
digest = hashlib.sha256(out.read_bytes()).hexdigest()
out.with_suffix(out.suffix + '.sha256').write_text(digest + '  ' + out.name + '\n')
print(json.dumps({'archive': str(out), 'files': len(files), 'bytes': out.stat().st_size, 'sha256': digest}, indent=2))
