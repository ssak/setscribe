<#
.SYNOPSIS
Asks for your setlist.fm API key and sets SETLISTFM_API_KEY for your Windows
user account.

.DESCRIPTION
The key is typed without being shown and saved as a user environment
variable, so programs started from now on see it (the packaged app, new
terminals, VS Code once reopened). Running it again replaces the key.

  powershell -ExecutionPolicy Bypass -File scripts\set-api-key.ps1
  . .\scripts\set-api-key.ps1     (also sets it in this PowerShell window)

Or double-click scripts\set-api-key.cmd. To remove the key, run:
  [Environment]::SetEnvironmentVariable('SETLISTFM_API_KEY', $null, 'User')

Get a key at https://www.setlist.fm/settings/api.
#>

$name = 'SETLISTFM_API_KEY'

if ([Environment]::GetEnvironmentVariable($name, 'User')) {
    Write-Host 'A setlist.fm API key is already set. Enter a new one to replace it,'
    Write-Host 'or press Enter to keep it.'
}

$secure = Read-Host -AsSecureString 'setlist.fm API key (input hidden)'
# Works in Windows PowerShell 5.1 as well as PowerShell 7.
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
$key = "$key".Trim()

if (-not $key) {
    Write-Host 'Nothing entered; the key is unchanged.'
    return
}
if ($key -match '\s') {
    Write-Host 'That key contains spaces; nothing changed.' -ForegroundColor Red
    return
}
# setlist.fm keys look like 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.
if ($key -notmatch '^[0-9A-Fa-f]{8}-([0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}$') {
    $reply = Read-Host "That doesn't look like a setlist.fm key. Save it anyway? [y/N]"
    if ($reply -notmatch '^[Yy]') {
        Write-Host 'Nothing changed.'
        return
    }
}

# Saved for the user and announced to Windows, so new programs see it.
[Environment]::SetEnvironmentVariable($name, $key, 'User')
# Also for this session (lasts beyond the script only when dot-sourced).
Set-Item -Path "Env:$name" -Value $key

Write-Host "Saved $name for your Windows account, ending ...$($key.Substring($key.Length - 4))."
Write-Host 'Close and reopen terminals and VS Code before starting the app from them.'
