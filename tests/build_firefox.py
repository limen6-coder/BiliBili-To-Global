import json, zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
manifest=json.loads((root/'manifest.json').read_text())
manifest.pop('version_name',None)
manifest['background']={'scripts':['settings/Regions.js', 'settings/Settings.js', 'translation/cacheStore.js', 'background.js']}
manifest['browser_specific_settings']={'gecko': {'id': 'bilibili-to-global@local.invalid', 'strict_min_version': '128.0', 'data_collection_permissions': {'required': ['websiteContent']}}}
out=root.parent/'BiliBili-To-Global-Firefox.zip'
with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED) as z:
    z.writestr('manifest.json',json.dumps(manifest,ensure_ascii=False,indent=2))
    for f in root.rglob('*'):
        rel=f.relative_to(root)
        if f.is_file() and not f.is_symlink() and not any(i.startswith('.') for i in rel.parts) and rel.parts[0] not in ('tests','manifest.json'):
            z.write(f,rel)
print(out)
