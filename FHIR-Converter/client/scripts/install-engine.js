/**
 * Cross-platform engine installer.
 * Runs client/install-engine.sh on Linux/Mac.
 * On Windows, tries bash (Git Bash / WSL), otherwise prints clear instructions.
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const clientDir = path.resolve(__dirname, '..');
const installScript = path.join(clientDir, 'scripts', 'install-engine.sh');

function runBash(bashExe) {
    if (!fs.existsSync(installScript)) {
        throw new Error(`install-engine.sh not found at: ${installScript}`);
    }

    // Use execFileSync to avoid going through cmd.exe (execSync uses a shell on Windows).
    execFileSync(bashExe, [installScript], {
        cwd: clientDir,
        stdio: 'inherit',
        windowsHide: true,
    });
}

if (os.platform() === 'win32') {
	const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
	if (fs.existsSync(gitBash)) {
		runBash(gitBash);
	} else {
		try {
			// Also works with WSL or any bash on PATH
			runBash('bash');
		} catch {
			console.warn('');
			console.warn('⚠  Could not run install-engine.sh automatically on Windows.');
			console.warn('   Install Git for Windows (https://git-scm.com) or WSL, then run from the FHIR-Converter directory:');
			console.warn('     node client/scripts/install-engine.js');
			console.warn('');
		}
	}
} else {
	// Linux / macOS — bash is always available
	runBash('bash');
}
