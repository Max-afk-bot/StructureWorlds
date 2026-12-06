from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from hashlib import sha256
import json
import subprocess
import sys

application = Path(__file__).resolve().parents[2]
android = application / 'android'
sdk = application / 'android-sdk'
tools = sdk / 'build-tools/34.0.0'
project_jdk = Path((application/'build-tools/jdk-17-path.txt').read_text().strip())

def run(*args):
    result = subprocess.run([str(a) for a in args], capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stdout + result.stderr)
    return result.stdout

with TemporaryDirectory(prefix='structureworld-native-check-') as folder:
    stage = Path(folder)
    run(project_jdk/'bin/javac', '--release', '8', '-proc:none', '-d', stage,
        android/'src/com/worldeditor/structureworld/WorldImportBudget.java',
        android/'tests/com/worldeditor/structureworld/WorldImportBudgetTest.java',
        android/'src/com/worldeditor/structureworld/WorldPaths.java',
        android/'tests/com/worldeditor/structureworld/WorldPathsTest.java',
        android/'src/com/worldeditor/structureworld/ExportAdSession.java',
        android/'tests/com/worldeditor/structureworld/ExportAdSessionTest.java',
        android/'src/com/worldeditor/structureworld/AdAgeGroup.java',
        android/'tests/com/worldeditor/structureworld/AdAgeGroupTest.java',
        android/'src/com/worldeditor/structureworld/AdConsentSession.java',
        android/'tests/com/worldeditor/structureworld/AdConsentSessionTest.java',
        android/'src/com/worldeditor/structureworld/BannerBounds.java',
        android/'tests/com/worldeditor/structureworld/BannerBoundsTest.java',
        android/'src/com/worldeditor/structureworld/CoinWallet.java',
        android/'src/com/worldeditor/structureworld/CoinRewardTicket.java',
        android/'src/com/worldeditor/structureworld/CoinRewardRecovery.java',
        android/'src/com/worldeditor/structureworld/CoinAdRequest.java',
        android/'tests/com/worldeditor/structureworld/CoinAdRequestTest.java',
        android/'tests/com/worldeditor/structureworld/CoinWalletTest.java',
        android/'tests/com/worldeditor/structureworld/CoinRewardRecoveryTest.java')
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.WorldImportBudgetTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.WorldPathsTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.ExportAdSessionTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.AdAgeGroupTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.AdConsentSessionTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.BannerBoundsTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.CoinWalletTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.CoinRewardRecoveryTest').strip())
    print(run('java', '-cp', stage, 'com.worldeditor.structureworld.CoinAdRequestTest').strip())

subprocess.run([sys.executable, str(Path(__file__).with_name('native-ads-lifecycle-check.py'))], check=True)

if '--native-only' in sys.argv:
    sys.exit(0)

web = {str(p.relative_to(application/'engine/dist')):p.read_bytes()
       for p in (application/'engine/dist').rglob('*') if p.is_file()}
for variant in ['debug', 'release-unsigned']:
    apk = android / ('StructureWorld-' + variant + '.apk')
    info = run(tools/'aapt2', 'dump', 'badging', apk)
    assert ('application-debuggable' in info) == (variant == 'debug'), info
    assert "sdkVersion:'26'" in info and "targetSdkVersion:'34'" in info, info
    permissions = run(tools/'aapt2', 'dump', 'permissions', apk)
    manifest = run(tools/'aapt2', 'dump', 'xmltree', '--file', 'AndroidManifest.xml', apk)
    assert any('usesCleartextTraffic' in line and line.rstrip().endswith('=false') for line in manifest.splitlines()), manifest
    for name in ['READ_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'MANAGE_EXTERNAL_STORAGE']:
        assert name not in permissions, permissions
    assert 'WRITE_EXTERNAL_STORAGE' in permissions and "maxSdkVersion='28'" in permissions, permissions
    run(tools/'zipalign', '-c', '-p', '4', apk)
    with ZipFile(apk) as z:
        dex = b''.join(z.read(name) for name in z.namelist() if name.startswith('classes') and name.endswith('.dex'))
        publisher = b'2015810845934857'
        assert (publisher in dex) == (variant != 'debug'), 'Debug must use demo units; release must use the production banner'
        assert b'com/google/android/gms/ads/AdView' in dex, 'Google banner SDK missing'
        assert b'com/google/android/gms/ads/rewarded/RewardedAd' in dex, 'Google Rewarded SDK missing'
        assert b'claimFreeCoins' in dex and b'coin-earned-reward' in dex, 'Free claims or durable reward recovery missing'
        assert (b'ca-app-pub-3940256099942544/5224354917' in dex) == (variant == 'debug'), 'Incorrect demo Rewarded configuration'
        for unit in [b'ca-app-pub-2015810845934857/6118610693', b'ca-app-pub-2015810845934857/1600996782', b'ca-app-pub-2015810845934857/3508743318']:
            assert (unit in dex) == (variant != 'debug'), 'Incorrect export/menu ad-unit configuration'
        packed = {n.removeprefix('assets/www/'):z.read(n) for n in z.namelist()
                  if n.startswith('assets/www/') and not n.endswith('/')}
    assert packed == web, 'Packaged web files differ from the current build'
    inventory = json.loads(packed['licenses/runtime-inventory.json'])
    assert inventory['lockSha256'] == sha256((android/'gradle.lockfile').read_bytes()).hexdigest(), 'Refresh notices after changing native dependencies'
    for jar in inventory['vendored']:
        assert jar['sha256'] == sha256((android/'libs'/jar['file']).read_bytes()).hexdigest(), 'Refresh vendored library notices'
    for font in json.loads(packed['licenses/font-sources.json']):
        assert sha256(packed['fonts/'+font['file']]).hexdigest() == font['sha256'], 'Font differs from its recorded upstream asset'
    for name in ['Bloxat-PDoE.ttf', 'Minecrafter-MA3Dw.ttf', 'MinecraftTen-VGORe.ttf']:
        assert 'fonts/'+name not in packed, 'Uncleared legacy font was packaged'
    for name in ['Silkscreen-OFL.txt', 'PixelifySans-OFL.txt']:
        assert b'SIL OPEN FONT LICENSE' in packed['licenses/'+name], 'Font licence missing'
    notices = (application/'engine/src/legal/third-party-notices.txt').read_text()
    assert 'Permission is hereby granted, free of charge' in notices and 'Arjun Barrett' in notices and 'RikkaW' in notices
    assert any(b'Arjun Barrett' in data and b'Permission is hereby granted, free of charge' in data for name,data in packed.items() if name.endswith('.js')), 'Offline third-party notice text missing from APK'
    assert b'id="export-coin-menu"' in packed['index.html'] and b'id="export-get-coins-btn"' in packed['index.html'], 'Export/free-claim menu missing'
    assert b'id="coin-bonus-offer"' not in packed['index.html'], 'Unwanted extra confirmation remains'
    assert b'id="age-startup-status"' in packed['index.html'], 'Saved-age startup check missing'
    assert b'data-free-coins' not in packed['index.html'] and b'data-reward-coins' not in packed['index.html'], 'Old separate coin controls remain'
    assert not any(b'completeTestCoinAd' in data for data in packed.values()), 'Test-only reward fixture was packaged'
    app_id = 'ca-app-pub-3940256099942544~3347511713' if variant == 'debug' else 'ca-app-pub-2015810845934857~6506070616'
    assert app_id in manifest and 'com.google.android.gms.ads.APPLICATION_ID' in manifest, manifest
    build_variant = 'debug' if variant == 'debug' else 'release'
    task = 'compile' + build_variant.title() + 'JavaWithJavac'
    classes = android/'build/intermediates/javac'/build_variant/task/'classes/com/worldeditor/structureworld'
    own_classes = list(classes.rglob('*.class'))
    assert own_classes, 'App-owned compiled classes missing'
    for file in own_classes:
        data = file.read_bytes()
        assert b'addJavascriptInterface' not in data and b'android/webkit/JavascriptInterface' not in data, file
    result = subprocess.run([str(tools/'apksigner'), 'verify', str(apk)], capture_output=True, text=True)
    assert (result.returncode == 0) == (variant == 'debug'), result.stdout + result.stderr
    print(variant + ': runtime target, debugging, permissions, HTTPS policy, app bridge isolation, demo/production ads, alignment, web payload and signing state verified.')
