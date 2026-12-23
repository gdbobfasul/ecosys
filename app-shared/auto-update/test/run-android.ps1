# Version: 1.0252
# Тест на Android ъпдейтъра в симулатор: run-android.ps1 [папка на приложение, билднато с assembleSite]
param([string]$App = 'rustore\gl1-candle')
$root = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$android = "$root\$App\android"
$jdk = Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk-17*' | Select-Object -Last 1
$env:JAVA_HOME = $jdk.FullName
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = 'D:\Android\Sdk' }
$apk = "$android\app\build\outputs\apk\site\app-site.apk"
if (-not (Test-Path $apk)) { throw "Няма $apk - първо билд" }
$test = "$android\app\src\test\java\com\pupikes\update"
New-Item -ItemType Directory -Force $test | Out-Null
Copy-Item "$PSScriptRoot\UpdaterFlowTest.java" $test -Force
$init = Join-Path $env:TEMP 'pupikes-robolectric.gradle'
@"
allprojects { p -> if (p.name == 'app') { p.afterEvaluate {
  p.android.testOptions.unitTests.includeAndroidResources = true
  p.android.testOptions.unitTests.all { systemProperty 'pupikes.apk', '$($apk.Replace('\','/'))' }
  p.dependencies.add('testImplementation', 'org.robolectric:robolectric:4.11.1')
} } }
"@ | Out-File $init -Encoding ascii
Push-Location $android
try { .\gradlew.bat -I $init testSiteUnitTest --tests 'com.pupikes.update.*' -q; $rc = $LASTEXITCODE } finally { Pop-Location; Remove-Item "$android\app\src\test\java\com\pupikes" -Recurse -Force }
Get-ChildItem "$android\app\build\test-results\testSiteUnitTest\*UpdaterFlowTest.xml" | ForEach-Object { ([xml](Get-Content $_ -Raw -Encoding utf8)).testsuite | ForEach-Object { "тестове $($_.tests) · провалени $($_.failures) · грешки $($_.errors)"; $_.testcase | Where-Object failure | ForEach-Object { $_.name; $_.failure.InnerText.Substring(0, 700) } } }
exit $rc
