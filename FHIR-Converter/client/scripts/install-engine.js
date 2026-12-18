// Keep old automation from silently using a preview runtime.
console.error('The .NET 8 preview installer has been retired. Follow FHIR-Converter/BUILDING.md to build the pinned Engine and CLI from source.');
process.exitCode = 1;
