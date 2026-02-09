import { Plugin } from 'obsidian';
import { QuestBoardView, VIEW_TYPE_QUEST_BOARD } from './QuestBoardView';

export default class QuestBoardPlugin extends Plugin {
	async onload() {
		console.log('Loading Quest Board plugin');

		// Register the Quest Board view
		this.registerView(
			VIEW_TYPE_QUEST_BOARD,
			(leaf) => new QuestBoardView(leaf)
		);

		// Add ribbon icon to open Quest Board
		this.addRibbonIcon('check-square', 'Open Quest Board', () => {
			this.activateView();
		});

		// Add command to open Quest Board
		this.addCommand({
			id: 'open-quest-board',
			name: 'Open Quest Board',
			callback: () => {
				this.activateView();
			}
		});
	}

	async activateView() {
		const { workspace } = this.app;

		let leaf = workspace.getLeavesOfType(VIEW_TYPE_QUEST_BOARD)[0];

		if (!leaf) {
			// Create a new leaf in the right sidebar
			leaf = workspace.getRightLeaf(false);
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_QUEST_BOARD,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	onunload() {
		console.log('Unloading Quest Board plugin');
	}
}
