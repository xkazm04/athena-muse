Athena {version} for Windows 11.

**Which file**

- `Athena-{version}-windows-x64-setup.exe`: most computers, with an Intel or AMD processor.
- `Athena-{version}-windows-arm64-setup.exe`: computers with a Snapdragon or another ARM processor.

Not sure? Settings > System > About, the line "System type".

**Windows will warn you.** This build is not signed, so Windows says that it does not know who made it. "More info", then
"Run anyway" starts it. Do that only with a file from this page. To compare it first, run
`Get-FileHash <the file>` in PowerShell: the answer has to be the line in `SHA256SUMS.txt`.

**What it does.** It installs for you alone and asks for no administrator. Nothing else has to be installed first. Athena
needs an engine to think with, a key or a program you have, and asks for it at the first start. Only software projects
need [Git](https://git-scm.com/download/win).

**Newer versions.** Athena looks at this page once a day and tells you when there is one; Settings turns that off. Install
it over the old one, and your data stays. Removing Athena leaves your data too, unless you tick the box that deletes it.
