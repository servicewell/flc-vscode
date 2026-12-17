> ### ⚠️ **Notice**  
> This is a **Service Well AB maintained fork** of the [original Microsoft FHIR Converter VS Code Extension](https://github.com/microsoft/vscode-azurehealthcareapis-tools).  
> All modifications in this repository are made by **Service Well AB** and are licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).  
> This fork includes additional functionality and tools that may not be compatible with the upstream version.  
> For questions, contributions, or support, please contact us via GitHub or reach out directly to Service Well AB.

<br/>

# Set up a local development checkout

Clone [flc-vscode](https://github.com/servicewell/flc-vscode) and [flc-engine](https://github.com/servicewell/flc-engine) into sibling directories. Follow the [build instructions](BUILDING.md) to select the required Engine commit and install each project's locked dependencies. The build prepares `client/engine` from the checked source. Use a fresh checkout if that folder already exists.

Use VS Code 1.106.3 or later with a Node 22+ extension host. The source build uses Node 24. If the Windows test fixture download selects the wrong Bash executable, run `npm run download-templates:gitbash` from `FHIR-Converter` with Git for Windows installed in its default location.

See the [local VSIX installation guide](DEVELOPER_GUIDE_VSIX_BUILD.md) and [conversion examples](README.md).
