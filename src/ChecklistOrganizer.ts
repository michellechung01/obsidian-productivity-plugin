// Purpose: dynamically organizes checklist
// if checkbox is checked it is automatically moved to the bottom of the list
// u can drag a checked item up and down the list

import { Plugin, Editor, TFile } from 'obsidian';
import { EditorView, ViewPlugin } from '@codemirror/view';

// a top-level task: "- [ ] text" or "- [x] text"
const TASK = /^[-*+] \[([ xX])\] /;

// a task line plus any indented lines under it
type Block = string[];

const isDone = (line: string) => line.match(TASK)?.[1]?.toLowerCase() === 'x';
// identifies a task whether it is checked or not
const keyOf = (line: string) => line.replace(/\[[ xX]\]/, '[ ]');

// ---------- dragging ----------

// the lines (1-based, inclusive) of one task and its indented children
type Range = { first: number; last: number };

// every task block in the list that contains this line
function listAround(view: EditorView, lineNo: number): Range[] {
    const doc = view.state.doc;
    const text = (n: number) => doc.line(n).text;
    const inList = (n: number) => TASK.test(text(n)) || /^\s+\S/.test(text(n));

    let n = lineNo;
    while (n > 1 && inList(n - 1)) n--;
    while (n < lineNo && !TASK.test(text(n))) n++;

    const blocks: Range[] = [];
    for (; n <= doc.lines && inList(n); n++) {
        if (TASK.test(text(n))) blocks.push({ first: n, last: n });
        else blocks[blocks.length - 1]!.last = n;
    }
    return blocks;
}

function startDrag(event: MouseEvent, view: EditorView) {
    // plain left clicks only, so shift-click and double-click still select text
    if (event.button !== 0 || event.detail > 1) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;

    const target = event.target as HTMLElement;
    const lineEl = target.closest<HTMLElement>('.cm-line');
    if (!lineEl || target.closest('a, .cm-link, .cm-hmd-internal-link, .cm-underline')) return;

    const startDoc = view.state.doc;
    const lineNo = startDoc.lineAt(view.posAtDOM(lineEl)).number;
    if (!TASK.test(startDoc.line(lineNo).text)) return;
    const blocks = listAround(view, lineNo);
    const from = blocks.findIndex((b) => b.first === lineNo);
    if (from === -1) return;

    // stop the editor from selecting text while we drag
    event.preventDefault();
    const onCheckbox = target.matches('input[type="checkbox"]');
    if (!onCheckbox) event.stopPropagation();

    const dom = view.dom.ownerDocument;
    const rect = lineEl.getBoundingClientRect();
    const font = getComputedStyle(lineEl).font;

    let ghost: HTMLElement | null = null; // see-through copy of the line
    let marker: HTMLElement | null = null; // line showing where it will land

    const begin = () => {
        ghost = dom.body.createDiv({ cls: 'checklist-ghost' });
        ghost.appendChild(lineEl.cloneNode(true));
        ghost.style.width = `${rect.width}px`;
        ghost.style.font = font;

        marker = dom.body.createDiv({ cls: 'checklist-drop-line' });
        marker.style.left = `${rect.left}px`;
        marker.style.width = `${rect.width}px`;
        lineEl.classList.add('checklist-dragging');
    };

    const offsetY = event.clientY - rect.top;
    let to: number | null = null; // insert before blocks[to]

    const move = (e: MouseEvent) => {
        if (!ghost) {
            // a small wobble still counts as a click
            if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 5) return;
            begin();
        }
        ghost!.style.left = `${rect.left}px`;
        ghost!.style.top = `${e.clientY - offsetY}px`;

        // pick the gap between tasks that is closest to the pointer
        let best = Infinity;
        for (let k = 0; k <= blocks.length; k++) {
            const atEnd = k === blocks.length;
            const line = view.state.doc.line(atEnd ? blocks[k - 1]!.last : blocks[k]!.first);
            const coords = view.coordsAtPos(atEnd ? line.to : line.from);
            if (!coords) continue; // scrolled far out of view
            const y = atEnd ? coords.bottom : coords.top;
            if (Math.abs(e.clientY - y) < best) {
                best = Math.abs(e.clientY - y);
                to = k;
                marker!.style.top = `${y - 1}px`;
            }
        }
    };

    const stop = () => {
        ghost?.remove();
        marker?.remove();
        lineEl.classList.remove('checklist-dragging');
        dom.removeEventListener('mousemove', move);
        dom.removeEventListener('mouseup', drop);
        dom.removeEventListener('keydown', escape, true);
    };

    const drop = (e: MouseEvent) => {
        const dragged = ghost !== null;
        stop();
        if (!dragged) {
            // it was just a click: put the cursor there (checkboxes handle themselves)
            if (!onCheckbox) {
                const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
                view.dispatch({ selection: { anchor: pos } });
                view.focus();
            }
            return;
        }
        // don't let the end of a drag tick the checkbox
        const swallow = (c: Event) => {
            c.preventDefault();
            c.stopPropagation();
        };
        dom.addEventListener('click', swallow, true);
        window.setTimeout(() => dom.removeEventListener('click', swallow, true), 0);
        // nothing to do if it stayed put or the note changed mid-drag
        if (to === null || to === from || to === from + 1 || view.state.doc !== startDoc) return;

        const texts = blocks.map((b) =>
            startDoc.sliceString(startDoc.line(b.first).from, startDoc.line(b.last).to)
        );
        const [moved] = texts.splice(from, 1);
        texts.splice(to > from ? to - 1 : to, 0, moved!);

        // one edit, so the organizer sees it as a reorder
        view.dispatch({
            changes: {
                from: startDoc.line(blocks[0]!.first).from,
                to: startDoc.line(blocks[blocks.length - 1]!.last).to,
                insert: texts.join('\n'),
            },
            userEvent: 'move.line',
        });
    };

    const escape = (e: KeyboardEvent) => {
        if (e.key === 'Escape') stop();
    };

    dom.addEventListener('mousemove', move);
    dom.addEventListener('mouseup', drop);
    dom.addEventListener('keydown', escape, true);
}

// lets you press anywhere on a task line and drag it
const dragTasks = ViewPlugin.fromClass(
    class {
        private onDown: (e: MouseEvent) => void;
        constructor(private view: EditorView) {
            this.onDown = (e) => startDrag(e, view);
            view.dom.addEventListener('mousedown', this.onDown, true);
        }
        destroy() {
            this.view.dom.removeEventListener('mousedown', this.onDown, true);
        }
    }
);

export class ChecklistOrganizer {
    private plugin: Plugin;
    // each file's lines before the latest edit
    private snapshots = new Map<string, string[]>();
    // each file's preferred task order, used when unchecking
    private homes = new Map<string, string[]>();

    constructor(plugin: Plugin) {
        this.plugin = plugin;
    }

    // register listener for checkbox changes
    register() {
        const { workspace } = this.plugin.app;

        // makes task lines draggable
        this.plugin.registerEditorExtension(dragTasks);

        this.plugin.registerEvent(
            workspace.on('file-open', (file) => {
                if (file) void this.load(file);
            })
        );
        this.plugin.registerEvent(
            workspace.on('editor-change', (editor, info) => {
                if (info.file) this.onCheckboxChange(editor, info.file.path);
            })
        );
        // the note that is already open doesn't trigger 'file-open'
        workspace.onLayoutReady(() => {
            const file = workspace.getActiveFile();
            if (file) void this.load(file);
        });
    }

    private async load(file: TFile) {
        const lines = (await this.plugin.app.vault.cachedRead(file)).split(/\r?\n/);
        this.snapshots.set(file.path, lines);
        this.rememberOrder(file.path, lines);
    }

    // react to a checkbox click or lines being moved
    private onCheckboxChange(editor: Editor, path: string) {
        const old = editor.getValue();
        const lines = old.split('\n');
        const before = this.snapshots.get(path);
        this.snapshots.set(path, lines);
        if (!before) return this.rememberOrder(path, lines);

        const toggled = this.findToggle(before, lines);
        // ordinary typing: don't move anything
        if (toggled === null && !this.isReorder(before, lines)) {
            return this.rememberOrder(path, lines);
        }

        const reopened = toggled !== null && !isDone(lines[toggled]!) ? keyOf(lines[toggled]!) : null;
        const result = this.organize(lines, this.homes.get(path) ?? [], reopened);
        this.snapshots.set(path, result);
        this.rememberOrder(path, result);

        const next = result.join('\n');
        if (next === old) return;

        // replace only the part of the note that changed
        let p = 0;
        let s = 0;
        while (p < old.length && old[p] === next[p]) p++;
        while (s < Math.min(old.length, next.length) - p && old[old.length - 1 - s] === next[next.length - 1 - s]) s++;
        editor.replaceRange(next.slice(p, next.length - s), editor.offsetToPos(p), editor.offsetToPos(old.length - s));
    }

    // line number of the clicked checkbox, or null
    private findToggle(before: string[], after: string[]): number | null {
        if (before.length !== after.length) return null;
        const changed = after.map((_, i) => i).filter((i) => before[i] !== after[i]);
        if (changed.length !== 1) return null;
        const i = changed[0]!;
        const a = before[i]!;
        const b = after[i]!;
        if (!TASK.test(a) || !TASK.test(b) || keyOf(a) !== keyOf(b)) return null;
        return isDone(a) !== isDone(b) ? i : null;
    }

    // same lines in a different order (dragging or "move line up/down")
    private isReorder(before: string[], after: string[]): boolean {
        const sorted = (lines: string[]) => [...lines].sort().join('\n');
        return before.join('\n') !== after.join('\n') && sorted(before) === sorted(after);
    }

    // in every list: unchecked tasks first, checked tasks last
    private organize(lines: string[], home: string[], reopened: string | null): string[] {
        const result: string[] = [];
        let i = 0;
        while (i < lines.length) {
            if (!TASK.test(lines[i]!)) {
                result.push(lines[i++]!);
                continue;
            }
            const blocks: Block[] = [];
            while (i < lines.length && TASK.test(lines[i]!)) {
                const block = [lines[i++]!];
                while (i < lines.length && /^\s+\S/.test(lines[i]!)) block.push(lines[i++]!);
                blocks.push(block);
            }
            const open = blocks.filter((b) => !isDone(b[0]!));
            const done = blocks.filter((b) => isDone(b[0]!));
            if (reopened) this.restorePosition(open, home, reopened);
            result.push(...open.flat(), ...done.flat());
        }
        return result;
    }

    // move an unchecked task back to where it used to be
    private restorePosition(open: Block[], home: string[], key: string) {
        const from = open.findIndex((b) => keyOf(b[0]!) === key);
        const rank = home.indexOf(key);
        if (from === -1 || rank === -1) return;
        const [block] = open.splice(from, 1);
        const to = open.findIndex((b) => home.indexOf(keyOf(b[0]!)) > rank);
        open.splice(to === -1 ? open.length : to, 0, block!);
    }

    // unchecked tasks set the order; checked tasks keep their old place in it
    private rememberOrder(path: string, lines: string[]) {
        const tasks = lines.filter((l) => TASK.test(l));
        const old = this.homes.get(path) ?? [];
        const order = tasks.filter((l) => !isDone(l)).map(keyOf);
        const done = new Set(tasks.filter(isDone).map(keyOf));

        old.forEach((key, rank) => {
            if (!done.has(key)) return;
            const at = order.findIndex((k) => old.indexOf(k) > rank);
            order.splice(at === -1 ? order.length : at, 0, key);
        });
        done.forEach((key) => {
            if (!order.includes(key)) order.push(key);
        });
        this.homes.set(path, order);
    }
}
