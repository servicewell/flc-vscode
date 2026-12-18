import * as path from 'path';
import * as vscode from 'vscode';
import { applyPlan, touchesDestination, assistants, contextPath, makePlan, readBundle, RecoveryError, Skill, skillStatus } from '../core/ai-assistance';

const viewId = 'vscode-fhir-liquid-converter.aiAssistance';
const commands = [
	{ id: 'installSkills', label: 'Install Skills', icon: 'cloud-download' },
	{ id: 'updateSkills', label: 'Update Skills', icon: 'sync' },
	{ id: 'viewSkills', label: 'View Skills', icon: 'book' },
	{ id: 'refreshProjectContext', label: 'Refresh Project Context', icon: 'refresh' },
];

export function registerAiAssistance(context: vscode.ExtensionContext) {
	const directory = context.asAbsolutePath('agent-skills');
	const load = () => readBundle(directory);
	const refresh = new vscode.EventEmitter<void>();
	const provider: vscode.TreeDataProvider<vscode.TreeItem> = {
		onDidChangeTreeData: refresh.event,
		getTreeItem: item => item,
		async getChildren() {
			const rows = commands.map(command => {
				const row = new vscode.TreeItem(command.label);
				row.iconPath = new vscode.ThemeIcon(command.icon);
				row.command = { command: `${viewId}.${command.id}`, title: command.label };
				return row;
			});
			try {
				const bundle = await load();
				const available = new vscode.TreeItem('Available Skills');
				available.description = summarize(bundle.map(skill => skill.version));
				available.tooltip = bundle.map(skill => `${skill.name} ${skill.version}`).join('\n');
				rows.push(available);
				for (const folder of vscode.workspace.workspaceFolders ?? []) {
					for (const assistant of assistants) {
						const states = await skillStatus(folder.uri.fsPath, assistant.skills, bundle);
						const installed = states.filter(state => state.state === 'managed').map(state => state.version);
						const conflicts = states.filter(state => state.state === 'conflict').length;
						const row = new vscode.TreeItem(`${folder.name} · ${assistant.name}`);
						row.description = `${summarize(installed)} · ${installed.length}/${bundle.length} installed` +
							(conflicts ? ` · ${conflicts} protected` : '');
						row.tooltip = states.map((state, index) =>
							`${state.name}: ${state.version ?? state.state}${state.state === 'conflict' ? ' (protected)' : ''}` +
							` · available ${bundle[index].version}`).join('\n');
						rows.push(row);
					}
				}
			} catch (error) {
				const row = new vscode.TreeItem('Could not read Skills versions');
				row.tooltip = String(error);
				rows.push(row);
			}
			return rows;
		},
	};
	const view = vscode.window.createTreeView(viewId, { treeDataProvider: provider });
	context.subscriptions.push(view, refresh, view.onDidChangeVisibility(({ visible }) => {
		if (visible) {
			refresh.fire();
		}
	}), vscode.workspace.onDidChangeWorkspaceFolders(() => refresh.fire()));

	async function showRecovery(backups: string[]) {
		if (!backups.length) {
			return;
		}
		const recovery = ['# FLC recovery files', '', 'Close other editors and check for late saves before deleting these backups.', '', ...backups.map(file => '- ' + file)];
		await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({
			language: 'markdown', content: recovery.join('\n') + '\n',
		}), { preview: false });
	}

	let busy = false;
	async function changeProject(action: 'install' | 'update' | 'context') {
		if (busy) {
			return;
		}
		busy = true;
		try {
			if (!vscode.workspace.isTrusted) {
				await vscode.window.showWarningMessage('Trust this workspace before installing Skills or writing FLC project context.');
				return;
			}
			const folders = vscode.workspace.workspaceFolders ?? [];
			if (!folders.length) {
				await vscode.window.showInformationMessage('Open an FLC project folder to manage Skills and project context.');
				return;
			}
			const folder = folders.length === 1 ? folders[0] : (await vscode.window.showQuickPick(
				folders.map(folder => ({ label: folder.name, description: folder.uri.fsPath, folder })),
				{ placeHolder: 'Choose the FLC project folder' },
			))?.folder;
			if (!folder) {
				return;
			}
			const root = folder.uri.fsPath;
			const bundle = action === 'context' ? [] : await load();
			const plan = await makePlan(root, bundle, action);
			if (!plan.changelog.length) {
				await vscode.window.showInformationMessage('FLC AI Assistance has no changes to apply.');
				return;
			}
			const preview = [
				`# FLC AI Assistance changes for ${folder.name}`, '', ...plan.changelog.map(line => '- ' + line),
			];
			if (plan.changes.some(change => change.before)) {
				preview.push('', 'Replaced originals stay in sibling .flc-stage-*/previous backups. Review late saves before removing them. Keep backups out of source control.');
			}
			const documents = plan.changes.filter(change => change.kind === 'document');
			for (const change of documents) {
				const content = change.target === contextPath ? change.after : change.after.subarray(change.before?.length ?? 0);
				preview.push('', `## ${change.target}`, '', content.toString('utf8'));
			}
			await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({
				language: 'markdown', content: preview.join('\n') + '\n',
			}), { preview: true });
			if (!plan.changes.length) {
				return;
			}
			const choice = await vscode.window.showInformationMessage(
				'Review the FLC AI Assistance preview before writing changes.', 'Apply Changes',
			);
			if (choice !== 'Apply Changes') return;
			const checkAccess = () => {
				if (!vscode.workspace.isTrusted || !(vscode.workspace.workspaceFolders ?? [])
					.some(current => current.uri.toString() === folder.uri.toString())) {
					throw new Error('The selected project is no longer open and trusted. Review the project before trying again.');
				}
			};
			checkAccess();
			const changedPaths = plan.changes.map(change => path.join(root, change.target));
			const checkEditors = () => {
				if (vscode.workspace.textDocuments.some(doc => doc.isDirty && doc.uri.scheme === 'file' &&
					changedPaths.some(target => touchesDestination(target, doc.uri.fsPath)))) {
					throw new Error('Save or close unsaved files at the proposed destinations and preview the changes again.');
				}
			};
			await showRecovery(await applyPlan(root, plan, checkEditors, checkAccess));
			await vscode.window.showInformationMessage('FLC AI Assistance changes applied. Start a fresh assistant session to load project changes.');
		} catch (error) {
			vscode.window.showErrorMessage(`FLC AI Assistance: ${error.message}`);
			if (error instanceof RecoveryError) {
				await showRecovery(error.backups);
			}
		} finally {
			busy = false;
			refresh.fire();
		}
	}

	context.subscriptions.push(
		vscode.commands.registerCommand(`${viewId}.installSkills`, () => changeProject('install')),
		vscode.commands.registerCommand(`${viewId}.updateSkills`, () => changeProject('update')),
		vscode.commands.registerCommand(`${viewId}.refreshProjectContext`, () => changeProject('context')),
		vscode.commands.registerCommand(`${viewId}.viewSkills`, async () => {
			try {
				const bundle: Skill[] = await load();
				const selected = await vscode.window.showQuickPick(bundle.map(skill => ({
					label: skill.name, description: skill.version,
				})), { placeHolder: 'Open a bundled FLC Skill' });
				if (selected) {
					// Render a copy so viewing a Skill cannot edit the installed extension.
					const skill = bundle.find(skill => skill.name === selected.label);
					const file = await vscode.window.showQuickPick([...skill.files.keys()].map(name => ({ label: name })), {
						placeHolder: `Choose a file in ${skill.name}`,
					});
					if (file) {
						await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({
							language: 'markdown', content: skill.files.get(file.label).toString('utf8'),
						}), { preview: true });
					}
				}
			} catch (error) {
				vscode.window.showErrorMessage(`FLC AI Assistance: ${error.message}`);
			}
		}),
	);
}

function summarize(versions: string[]): string {
	return [...new Set(versions)].join(', ') || 'None';
}
