// Update only from a reviewed, clean checkout. Packaging verifies the vendored bytes offline.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const target = path.join(root, 'agent-skills');
const lock = path.join(root, 'skills.lock.json');
const repo = 'servicewell/flc-mcp';
function inventory(folder) {
    const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter(f => !f.isDirectory()).map(f => {
            if (!f.isFile()) throw new Error('Unexpected Skill link');
            return path.relative(folder, path.join(f.parentPath, f.name)).split(path.sep).join('/');
        }).sort();
    if (files.length !== 8 || files.filter(f => /^flc-[a-z-]+\/SKILL.md$/.test(f)).length !== 6) {
        throw new Error('Expected six Skills and two references');
    }
    return Object.fromEntries(files.map(f => [f, crypto.createHash('sha256')
        .update(fs.readFileSync(path.join(folder, f))).digest('hex')]));
}
function verify(folder, lockPath) {
    const pin = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (pin.repo !== repo || !/^[0-9a-f]{40}$/.test(pin.commit) ||
        JSON.stringify(pin.files) !== JSON.stringify(inventory(folder))) throw new Error('Skill drift');
    return pin;
}

const previous = verify(target, lock);
if (process.argv[2]) {
    const checkout = path.resolve(process.argv[2]);
    const git = (...args) => execFileSync('git', ['-C', checkout, ...args], { encoding: 'utf8' }).trim();
    const commit = git('rev-parse', 'HEAD');
    if (commit !== process.argv[3] || git('status', '--porcelain', '--', 'skills') ||
        !git('remote', 'get-url', 'origin').replace(/\.git$/, '').endsWith('/' + repo)) {
        throw new Error('Supply the authoritative checkout and reviewed full commit');
    }
    const source = path.join(checkout, 'skills');
    const files = inventory(source);
    // Stage a complete replacement so renamed references cannot leave stale files behind.
    const stage = fs.mkdtempSync(path.join(root, '.flc-snapshot-'));
    const next = path.join(stage, 'next');
    const nextLock = path.join(stage, 'next.json');
    const backup = path.join(stage, 'previous');
    const backupLock = path.join(stage, 'previous.json');
    let movedTree = false, movedLock = false, installedTree = false, installedLock = false;
    try {
        for (const f of Object.keys(files)) {
            fs.mkdirSync(path.dirname(path.join(next, f)), { recursive: true });
            fs.copyFileSync(path.join(source, f), path.join(next, f), fs.constants.COPYFILE_EXCL);
        }
        fs.writeFileSync(nextLock, JSON.stringify({ repo, commit, files }, null, 2) + '\n', { flag: 'wx' });
        verify(next, nextLock);
        if (JSON.stringify(verify(target, lock)) !== JSON.stringify(previous)) throw new Error('Skills changed during update');
        fs.renameSync(target, backup);
        movedTree = true;
        fs.renameSync(lock, backupLock);
        movedLock = true;
        fs.renameSync(next, target);
        installedTree = true;
        fs.renameSync(nextLock, lock);
        installedLock = true;
        verify(target, lock);
    } catch (error) {
        try {
            if (installedLock) fs.renameSync(lock, nextLock);
            if (installedTree) fs.renameSync(target, next);
            if (movedLock) fs.renameSync(backupLock, lock);
            if (movedTree) fs.renameSync(backup, target);
        } catch (recovery) {
            throw new Error('Could not restore the previous snapshot. Check ' + stage, { cause: recovery });
        }
        fs.rmSync(stage, { recursive: true, force: true });
        throw error;
    }
    fs.rmSync(stage, { recursive: true, force: true });
}
const pin = verify(target, lock);
console.log('Verified six Skills and two references from ' + repo + '@' + pin.commit);
