param(
  [string]$BaseUrl = "https://energywithmark.com.au",
  [string]$ExpectedRelease = "",
  [switch]$SkipSourceSyntax
)

$ErrorActionPreference = "Stop"
$failures = [System.Collections.Generic.List[string]]::new()
$passed = 0

function Assert-True([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw $Message }
}

function Get-Response([string]$Url) {
  try {
    $response = Invoke-WebRequest -Uri $Url -MaximumRedirection 0 -TimeoutSec 20 -UseBasicParsing
    return [pscustomobject]@{
      Status = [int]$response.StatusCode
      Body = [string]$response.Content
      Location = [string]$response.Headers["Location"]
    }
  } catch {
    $webResponse = $_.Exception.Response
    if ($null -eq $webResponse) { throw }
    if ($webResponse -is [System.Net.Http.HttpResponseMessage]) {
      return [pscustomobject]@{
        Status = [int]$webResponse.StatusCode
        Body = ""
        Location = if ($null -ne $webResponse.Headers.Location) { $webResponse.Headers.Location.ToString() } else { "" }
      }
    }
    $reader = [System.IO.StreamReader]::new($webResponse.GetResponseStream())
    try { $body = $reader.ReadToEnd() } finally { $reader.Dispose() }
    return [pscustomobject]@{
      Status = [int]$webResponse.StatusCode
      Body = $body
      Location = [string]$webResponse.Headers["Location"]
    }
  }
}

function Check([string]$Name, [scriptblock]$Action) {
  try {
    & $Action
    $script:passed++
    Write-Host "PASS $Name"
  } catch {
    $script:failures.Add("${Name}: $($_.Exception.Message)")
    Write-Host "FAIL $Name — $($_.Exception.Message)"
  }
}

# The homepage is intentionally a navigation and conversion page.
# The enquiry form moved to /free-assessment/; checking for it on / would
# falsely fail an otherwise valid Production release.
Check "homepage routes visitors to the live energy check and assessment" {
  $r = Get-Response "$BaseUrl/"
  Assert-True ($r.Status -eq 200) "Expected HTTP 200; got $($r.Status)."
  Assert-True ($r.Body.Contains('href="/energy-check/"')) "Homepage 60-second check link is missing."
  Assert-True ($r.Body.Contains('href="/free-assessment/?request=assessment#enquire"')) "Homepage assessment link is missing."
}

Check "free assessment serves the consent-based enquiry and multi-site form" {
  $r = Get-Response "$BaseUrl/free-assessment/"
  Assert-True ($r.Status -eq 200) "Expected HTTP 200; got $($r.Status)."
  Assert-True ($r.Body.Contains('id="enquiry-form"')) "Assessment enquiry form is missing."
  Assert-True ($r.Body.Contains('name="consent"')) "Required service-response consent is missing."
  Assert-True ($r.Body.Contains('name="marketing_consent"')) "Separate optional marketing permission is missing."
  Assert-True ($r.Body.Contains('id="multi-site-fields"')) "Structured multi-site intake is missing."
  Assert-True ($r.Body.Contains('id="add-site"')) "The add-site control is missing."
}

Check "60-second check has the required inputs and assessment handoff" {
  $r = Get-Response "$BaseUrl/energy-check/"
  Assert-True ($r.Status -eq 200) "Expected HTTP 200; got $($r.Status)."
  Assert-True ($r.Body.Contains('id="quick-calculator"')) "Quick check form is missing."
  foreach ($field in @("property_type", "postcode", "bill", "billing_frequency", "usage_timing", "existing_solar")) {
    Assert-True ($r.Body.Contains("name=`"$field`"")) "Required quick-check field '$field' is missing."
  }
  Assert-True ($r.Body.Contains('id="estimate"')) "Quick-check result output is missing."
  Assert-True ($r.Body.Contains('id="carry-to-enquiry"')) "Quick-check assessment handoff is missing."
}

Check "privacy page explains current bill-file retention" {
  $r = Get-Response "$BaseUrl/privacy/"
  Assert-True ($r.Status -eq 200) "Expected HTTP 200; got $($r.Status)."
  Assert-True ($r.Body.Contains("Uploaded bills are not removed on a set date at this time")) "Live privacy page must disclose that no automatic retention purge is currently active."
  Assert-True ($r.Body.Contains("We have not yet confirmed when backup copies are removed by the provider")) "Live privacy page must disclose uncertain provider backup deletion timing."
}

Check "health route confirms current production database and schema" {
  $r = Get-Response "$BaseUrl/api/health"
  if ($r.Status -ne 200) {
    $sample = if ($r.Body.Length -gt 300) { $r.Body.Substring(0,300) } else { $r.Body }
    throw "Production health HTTP $($r.Status). Public response: $sample"
  }
  $health = $r.Body | ConvertFrom-Json
  Assert-True ($health.ok -eq $true) "Health response is not ok."
  Assert-True ($health.database -eq "reachable") "Database is not reported reachable."
  Assert-True ($health.schema -eq "crm_ready") "CRM schema is not reported ready."
  if ($ExpectedRelease) { Assert-True ($health.release -eq $ExpectedRelease) "Expected release '$ExpectedRelease'; got '$($health.release)'." }
}

Check "CRM page and CRM API remain behind Cloudflare Access" {
  foreach ($path in @("/crm/", "/api/crm/enquiries", "/api/crm/communications/send", "/api/crm/communications/reply", "/api/crm/communications/attachment?message_id=smoke&attachment_id=smoke")) {
    $r = Get-Response "$BaseUrl$path"
    Assert-True ($r.Status -in @(301, 302, 303, 307, 308, 401, 403)) "Expected an Access challenge for $path; got HTTP $($r.Status)."
    if ($r.Status -in @(301, 302, 303, 307, 308)) {
      Assert-True ($r.Location -match "cloudflareaccess") "Redirect for $path did not point to Cloudflare Access."
    }
  }
}

Check "www canonical redirect preserves the path and query" {
  $path = "/calculator/?source=ewm-smoke"
  $r = Get-Response "https://www.energywithmark.com.au$path"
  Assert-True ($r.Status -in @(301, 302, 307, 308)) "Expected a redirect; got HTTP $($r.Status)."
  $target = [Uri]::new([Uri]"https://www.energywithmark.com.au", $r.Location)
  Assert-True ($target.Host -eq "energywithmark.com.au") "Redirect target was '$($target.Host)'."
  Assert-True ($target.AbsolutePath -eq "/calculator/") "Redirect path was '$($target.AbsolutePath)'."
  Assert-True ($target.Query -eq "?source=ewm-smoke") "Redirect query was '$($target.Query)'."
}

if (-not $SkipSourceSyntax) {
  Check "first-party browser scripts parse before release" {
    $root = Resolve-Path (Join-Path $PSScriptRoot "..")
    foreach ($file in @("site.js", "calculator.js", "crm.js", "communications.js")) {
      $path = Join-Path $root $file
      if (-not (Test-Path -LiteralPath $path)) { throw "Missing source file: $path" }
      $result = & node --check $path 2>&1
      if ($LASTEXITCODE -ne 0) { throw "node --check failed for ${file}: $result" }
    }
  }
}

Write-Host "`nProduction smoke checks: $passed passed, $($failures.Count) failed. No customer data was submitted or modified."
if ($failures.Count -gt 0) { exit 1 }

