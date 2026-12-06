"""Refresh offline notices from the locked, already downloaded runtime artifacts.

Run after resolving Android dependencies. No network access or new dependency is used.
"""
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
import json
import re
import xml.etree.ElementTree as ET

engine = Path(__file__).resolve().parents[1]
application = engine.parent
lock = application / 'android/gradle.lockfile'
cache = application / 'build-cache/gradle/caches/modules-2/files-2.1'
sections = []


def include(title, text):
    sections.append(title + '\n' + '=' * 72 + '\n' + text.strip() + '\n')


include('StructureWorld third-party notices',
        'StructureWorld code is proprietary. Bundled third-party components remain under '
        'their own licences. Font files are unmodified upstream distributions. '
        'Google Mobile Ads/UMP are supplied under their SDK terms; their provided '
        'third-party notices are preserved below. This notice does not grant rights '
        'to Minecraft or other third-party brands and content.')
for name in ['three', 'fflate']:
    package = json.loads((engine / 'node_modules' / name / 'package.json').read_text())
    include(name + ' ' + package['version'],
            (engine / 'node_modules' / name / 'LICENSE').read_text())
for path in sorted((engine / 'public/licenses').glob('*.txt')):
    include(path.name, path.read_text())

coordinates = [line.split('=', 1)[0] for line in lock.read_text().splitlines()
               if '=' in line and 'releaseRuntimeClasspath' in line.split('=', 1)[1].split(',')]
inventory = []
embedded = {}
for coordinate in coordinates:
    group, name, version = coordinate.split(':')
    folder = cache / group / name / version
    poms = list(folder.glob('*/*.pom'))
    if len(poms) != 1:
        raise RuntimeError('Resolve the locked Android metadata first: ' + coordinate)
    pom = ET.fromstring(poms[0].read_bytes())
    licences = [{'name': item.findtext('{*}name'), 'url': item.findtext('{*}url')}
                for item in pom.findall('.//{*}licenses/{*}license')]
    # These Guava modules inherit their Apache licence from the parent POM.
    if not licences and group == 'com.google.guava':
        licences = [{'name': 'Apache License 2.0', 'url': 'https://www.apache.org/licenses/LICENSE-2.0'}]
    if not licences:
        raise RuntimeError('Review missing licence metadata: ' + coordinate)
    inventory.append({'component': coordinate, 'licences': licences})
    for artifact in list(folder.glob('*/*.jar')) + list(folder.glob('*/*.aar')):
        with ZipFile(artifact) as archive:
            entries = archive.namelist()
            if 'third_party_licenses.json' in entries and 'third_party_licenses.txt' in entries:
                # Some supplied ranges exceed the file. Split only unambiguous named sections; otherwise keep the whole text.
                labels = json.loads(archive.read('third_party_licenses.json'))
                text = archive.read('third_party_licenses.txt').decode('utf-8')
                pattern = re.compile(r'(?:\A|\n\n)(' + '|'.join(re.escape(name) for name in labels) + r'):\n\n')
                matches = list(pattern.finditer(text))
                if len(matches) == len(labels) and {match[1] for match in matches} == set(labels) and not text[:matches[0].start()].strip():
                    pieces = [(match[1], text[match.end():matches[i+1].start() if i+1 < len(matches) else len(text)])
                              for i, match in enumerate(matches)]
                else:
                    pieces = [('provided third-party notices', text)]
                for label, text in pieces:
                    digest = sha256(text.strip().encode()).hexdigest()
                    record = embedded.setdefault(digest, {'text': text, 'sources': []})
                    record['sources'].append(coordinate + ' / ' + label)
            for entry in archive.namelist():
                if entry in ['third_party_licenses.json', 'third_party_licenses.txt']:
                    continue
                if entry.endswith('/') or not any(word in entry.lower() for word in ['license', 'notice']):
                    continue
                data = archive.read(entry)
                digest = sha256(data).hexdigest()
                record = embedded.setdefault(digest, {'text': data.decode('utf-8'), 'sources': []})
                record['sources'].append(coordinate + ' / ' + entry)

include('Locked native runtime components', '\n'.join(
    item['component'] + '\n  ' + '; '.join(licence['name'] + ' — ' + licence['url']
                                          for licence in item['licences']) for item in inventory))
for record in embedded.values():
    include('Provided native notices: ' + ', '.join(record['sources']), record['text'])
vendored = [{'file': file.name, 'sha256': sha256(file.read_bytes()).hexdigest()}
            for file in sorted((application / 'android/libs').glob('*.jar'))]
include('Vendored Shizuku API libraries',
        'Upstream: https://github.com/RikkaApps/Shizuku-API\n'
        'Licence: MIT (Shizuku-LICENSE.txt above).\n' +
        '\n'.join(item['file'] + ' SHA-256 ' + item['sha256'] for item in vendored))
output = engine / 'src/legal'
output.mkdir(exist_ok=True)
(output / 'third-party-notices.txt').write_text('\n\n'.join(sections))
(engine / 'public/licenses/runtime-inventory.json').write_text(json.dumps({
    'lockSha256': sha256(lock.read_bytes()).hexdigest(), 'components': inventory,
    'vendored': vendored, 'embeddedNoticeGroups': len(embedded)}, indent=2) + '\n')
print('Packaged notices for', len(inventory), 'locked native artifacts,', len(vendored),
      'vendored jars, two JavaScript libraries and the replacement fonts.')
