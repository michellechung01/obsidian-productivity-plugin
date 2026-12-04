import {
	Editor,
	MarkdownView,
	MarkdownFileInfo,
	Modal,
	Notice,
	Plugin,
} from 'obsidian';
import {
	DEFAULT_SETTINGS,
	MyPluginSettings,
	SampleSettingTab,
} from './settings';
import { ExampleView, VIEW_TYPE_EXAMPLE } from './ViewEx';
import { ChecklistOrganizer } from './ChecklistOrganizer';

// Remember to rename these classes and interfaces!

/**
 * The plugin's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link ObsidianProductivityPlugin.onload}.
 */
export default class ObsidianProductivityPlugin extends Plugin {
	/** The current settings, loaded in {@link ObsidianProductivityPlugin.onload}. */
	settings!: MyPluginSettings;

	/**
	 * Called when the plugin is enabled. Register commands, views and
	 * event handlers here, so Obsidian can remove them when the plugin
	 * is disabled.
	 */
	async onload() {
		await this.loadSettings();

		// This creates an icon in the left ribbon.
		this.addRibbonIcon('rabbit', 'Bunny Productivity', (_evt: MouseEvent) => {
			// Called when the user clicks the icon.
			new Notice('This is a notice heyy!');
		});

		const checklistOrganizer = new ChecklistOrganizer(this);
		checklistOrganizer.register();
		// this.registerDomEvent(activeDocument, 'click', (_evt: MouseEvent) => {
		// 	new Notice('Click');
		// });

		// this.registerView(
		// 	VIEW_TYPE_EXAMPLE,
		// 	(leaf) => new ExampleView(leaf)
		// );

		// this.addRibbonIcon('layout-dashboard', 'Open React View', async () => {
		// 	const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_EXAMPLE);

		// 	// If the view is already open, close it
		// 	if (leaves.length > 0) {
		// 		leaves.forEach((leaf) => leaf.detach());
		// 		return;
		// 	}
		// 	// otherwise, open the view in a new leaf
		// 	const leaf = this.app.workspace.getRightLeaf(false);

		// 	if (leaf) {
		// 		await leaf.setViewState({
		// 		type: VIEW_TYPE_EXAMPLE,
		// 		active: true,
		// 	});
		// 		this.app.workspace.revealLeaf(leaf);
		// 	}
		// });

		// This adds a status bar item to the bottom of the app. Does not work on mobile apps.
		const statusBarItemEl = this.addStatusBarItem();
		statusBarItemEl.setText('Status bar text');

		// This adds a simple command that can be triggered anywhere
		this.addCommand({
			id: 'open-modal-simple',
			name: 'Open modal (simple)',
			callback: () => {
				new SampleModal(this.app).open();
			},
		});
		// This adds an editor command that can perform some operation on the current editor instance
		this.addCommand({
			id: 'replace-selected',
			name: 'Replace selected content',
			editorCallback: (
				editor: Editor,
				_ctx: MarkdownView | MarkdownFileInfo,
			) => {
				editor.replaceSelection('Sample editor command');
			},
		});
		// This adds a complex command that can check whether the current state of the app allows execution of the command
		this.addCommand({
			id: 'open-modal-complex',
			name: 'Open modal (complex)',
			checkCallback: (checking: boolean) => {
				// Conditions to check
				const markdownView =
					this.app.workspace.getActiveViewOfType(MarkdownView);
				if (markdownView) {
					// If checking is true, we're simply "checking" if the command can be run.
					// If checking is false, then we want to actually perform the operation.
					if (!checking) {
						new SampleModal(this.app).open();
					}

					// This command will only show up in Command Palette when the check function returns true
					return true;
				}
				return false;
			},
		});

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new SampleSettingTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app that doesn't belong to this plugin)
		// Using this function will automatically remove the event listener when this plugin is disabled.
		// this.registerDomEvent(activeDocument, 'click', (_evt: MouseEvent) => {
		// 	new Notice('Click');
		// });

		// When registering intervals, this function will automatically clear the interval when the plugin is disabled.
		this.registerInterval(
			window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000),
		);
	}

	/**
	 * Called when the plugin is disabled. Anything registered with the
	 * `register*` helpers is cleaned up automatically.
	 */
	onunload() {}

	/**
	 * Loads the saved settings, filling in a default for every value that
	 * has not been saved yet.
	 */
	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<MyPluginSettings>,
		);
	}

	/** Saves the current settings to the plugin's `data.json`. */
	async saveSettings() {
		await this.saveData(this.settings);
	}
}

/** A modal that shows a short message, opened by the sample commands. */
class SampleModal extends Modal {
	onOpen() {
		const { contentEl } = this;
		contentEl.setText('Woah!');
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
