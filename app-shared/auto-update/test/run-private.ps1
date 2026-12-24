# Version: 1.0252
# Телефонните програми извън магазините в симулатор (Robolectric): SendTo (бутони с парола, обща настройка) и Manager.
# Преди това: билд на трите с app-shared/android-apk/build.cjs. Двата теста вървят едновременно.
$root = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$env:JAVA_HOME = (Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk-17*' | Select-Object -Last 1).FullName
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = 'D:\Android\Sdk' }
$mgr = (Get-ChildItem "$root\desktop\pupikes-apps\manager-phone\release\*-release.apk" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName.Replace('\', '/')
$init = Join-Path $env:TEMP 'pupikes-robolectric-private.gradle'
@"
allprojects { p -> if (p.name == 'app') { p.afterEvaluate {
  p.android.testOptions.unitTests.includeAndroidResources = true
  p.android.testOptions.unitTests.all { systemProperty 'pupikes.manager', '$mgr' }
  p.dependencies.add('testImplementation', 'org.robolectric:robolectric:4.11.1')
} } }
"@ | Out-File $init -Encoding ascii
$sets = @(
  @{ dir = "$root\private\pupikes-sendto\android"; pkg = 'com\pupikes\update'; test = "$PSScriptRoot\AppGetTest.java" },
  @{ dir = "$root\desktop\pupikes-apps\manager-phone\android"; pkg = 'com\pupikes\manager'; test = "$root\desktop\pupikes-apps\test\PhoneManagerTest.java" })
$jobs = foreach ($s in $sets) {
  $to = "$($s.dir)\app\src\test\java\$($s.pkg)"
  New-Item -ItemType Directory -Force $to | Out-Null
  Copy-Item $s.test $to -Force
  Start-Job -ArgumentList $s.dir, $init -ScriptBlock { param($d, $i) Set-Location $d; & "$d\gradlew.bat" -I $i testDebugUnitTest --tests 'com.pupikes.*' -q --no-daemon | Out-String }
}
$out = $jobs | Wait-Job | Receive-Job
$bad = 0
foreach ($s in $sets) {
  $f = Get-ChildItem "$($s.dir)\app\build\test-results\testDebugUnitTest\*Test.xml" -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'com\.pupikes' }
  if (-not $f) { $bad = 1; "няма резултат за $($s.dir)"; continue }
  foreach ($x in $f) { $t = ([xml](Get-Content $x -Raw -Encoding utf8)).testsuite; "$($t.name): $($t.tests) теста, $([int]$t.failures + [int]$t.errors) провала"; if ([int]$t.failures + [int]$t.errors) { $bad = 1 }
    $t.testcase | Where-Object { $_.failure -or $_.error } | ForEach-Object { "  x $($_.name): " + ("$($_.failure.'#text')$($_.error.'#text')" -split "`n")[0..6] } }
}
if ($bad) { $out }
exit $bad
