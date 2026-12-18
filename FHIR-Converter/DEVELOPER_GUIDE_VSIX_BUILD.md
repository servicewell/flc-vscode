> ### 🚩 Notice  
> This is a **Service Well AB maintained fork** of the [original Microsoft FHIR Converter VS Code Extension](https://github.com/microsoft/vscode-azurehealthcareapis-tools).  
> All modifications in this repository are made by **Service Well AB** and are licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).  
> This fork includes additional functionality and tools that may not be compatible with the upstream version.  
> For questions, contributions, or support, please contact us via GitHub or reach out directly to Service Well AB.

<br/>

# Build and install a local VSIX

Follow [Build and package the VSIX](BUILDING.md) in a fresh checkout. The documented PowerShell command builds the pinned Engine and CLI from source, checks the packaged files and writes the VSIX to the path you supply. The old preview installer no longer downloads an Engine.

## Install the verified file locally

1. Open the **Extensions** view in VS Code.
2. Select **More Actions** and **Install from VSIX...**.
3. Choose the file from the build command and reload VS Code if prompted.
4. Check the installed extension version and try a [synthetic conversion](README.md).

Keep the candidate local while redistribution review is pending.
