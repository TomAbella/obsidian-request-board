import { StrictMode } from "react";
import { Root, createRoot } from "react-dom/client";
import { ItemView, WorkspaceLeaf } from "obsidian";
import QuestBoardApp from "./QuestBoardApp";

export const VIEW_TYPE_QUEST_BOARD = "quest-board-view";

export class QuestBoardView extends ItemView {
	root: Root | null = null;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
	}

	getViewType() {
		return VIEW_TYPE_QUEST_BOARD;
	}

	getDisplayText() {
		return "Quest Board";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		
		const rootEl = container.createDiv();
		this.root = createRoot(rootEl);
		
		this.root.render(
			<StrictMode>
				<QuestBoardApp app={this.app} />
			</StrictMode>
		);
	}

	async onClose() {
		this.root?.unmount();
	}
}
