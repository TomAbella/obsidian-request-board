import { useState, useEffect } from "react";
import { App } from "obsidian";

interface QuestBoardAppProps {
	app: App;
}

interface Task {
	text: string;
	done: boolean;
	dueDate: string | null;
	tags: string[];
	filePath: string;
	lineNumber: number;
}

// Calculate days until due date
function getDaysUntil(dateStr: string | null): number | null {
	if (!dateStr) return null;
	const now = new Date();
	now.setHours(0, 0, 0, 0);
	const due = new Date(dateStr + 'T00:00:00');
	return Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

// Get deadline styling based on urgency
function getDeadlineStyle(daysUntil: number | null): {
	color: string;
	bg: string;
	label: string;
	pulse: boolean;
} {
	if (daysUntil === null) {
		return { color: "#6b7280", bg: "rgba(107,114,128,0.08)", label: "", pulse: false };
	}
	
	if (daysUntil < 0) {
		return { color: "#f87171", bg: "rgba(248,113,113,0.15)", label: "Overdue", pulse: true };
	}
	if (daysUntil === 0) {
		return { color: "#fb923c", bg: "rgba(251,146,60,0.15)", label: "Due today", pulse: true };
	}
	if (daysUntil === 1) {
		return { color: "#fbbf24", bg: "rgba(251,191,36,0.12)", label: "Due tomorrow", pulse: false };
	}
	if (daysUntil <= 3) {
		return { color: "#fbbf24", bg: "rgba(251,191,36,0.08)", label: `Due in ${daysUntil}d`, pulse: false };
	}
	
	return { color: "#6b7280", bg: "rgba(107,114,128,0.08)", label: `Due in ${daysUntil}d`, pulse: false };
}

export default function QuestBoardApp({ app }: QuestBoardAppProps) {
	const [tasks, setTasks] = useState<Task[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [contextFilter, setContextFilter] = useState<string>("all");

	useEffect(() => {
		loadTasks();

		// Set up file watcher to auto-refresh when files change
		const eventRef = app.vault.on('modify', (file) => {
			// Only reload if it's a markdown file
			if (file.extension === 'md') {
				loadTasks();
			}
		});

		// Cleanup: unregister the event when component unmounts
		return () => {
			app.vault.offref(eventRef);
		};
	}, []);

	async function triageTask(task: Task, effortTag: string) {
		try {
			// Get the file
			const file = app.vault.getAbstractFileByPath(task.filePath);
			if (!file) {
				console.error("File not found:", task.filePath);
				return;
			}

			// Read the file content
			const content = await app.vault.read(file as any);
			const lines = content.split('\n');

			// Add the effort tag to the task line
			if (lines[task.lineNumber]) {
				const line = lines[task.lineNumber];
				// Add tag at the end of the line
				const newLine = line + ' ' + effortTag;
				lines[task.lineNumber] = newLine;

				// Write back to file
				await app.vault.modify(file as any, lines.join('\n'));

				// Reload tasks to reflect the change
				await loadTasks();
			}
		} catch (err: any) {
			console.error("Error triaging task:", err);
			setError(`Error triaging task: ${err.message}`);
		}
	}

	async function toggleTask(task: Task) {
		try {
			// Get the file
			const file = app.vault.getAbstractFileByPath(task.filePath);
			if (!file) {
				console.error("File not found:", task.filePath);
				return;
			}

			// Read the file content
			const content = await app.vault.read(file as any);
			const lines = content.split('\n');

			// Toggle the task on the specific line
			if (lines[task.lineNumber]) {
				const line = lines[task.lineNumber];
				const newLine = task.done 
					? line.replace(/- \[[xX]\]/, '- [ ]')  // Uncheck (handle both x and X)
					: line.replace(/- \[ \]/, '- [x]');    // Check (always use lowercase x)

				lines[task.lineNumber] = newLine;

				// Write back to file
				await app.vault.modify(file as any, lines.join('\n'));

				// Reload tasks to reflect the change
				await loadTasks();
			}
		} catch (err: any) {
			console.error("Error toggling task:", err);
			setError(`Error toggling task: ${err.message}`);
		}
	}

	async function loadTasks() {
		try {
			setLoading(true);
			setError(null);

			const allTasks: Task[] = [];

			// Get all markdown files in the vault
			const files = app.vault.getMarkdownFiles();

			// Scan each file for tasks
			for (const file of files) {
				const content = await app.vault.read(file);
				const lines = content.split('\n');

				lines.forEach((line, lineNumber) => {
					// Match task lines: - [ ] or - [x] or - [X] (case insensitive)
					const taskMatch = line.match(/^[\s]*-\s\[([ xX])\]\s(.+)$/);
					if (taskMatch) {
						const isDone = taskMatch[1].toLowerCase() === 'x';
						const taskText = taskMatch[2];

						// Extract tags
						const tagMatches = taskText.match(/#[\w/-]+/g) || [];
						
						// Extract due date (📅 YYYY-MM-DD format)
						const dueDateMatch = taskText.match(/📅\s*(\d{4}-\d{2}-\d{2})/);
						const dueDate = dueDateMatch ? dueDateMatch[1] : null;

						// Remove tags and due date from display text
						let cleanText = taskText
							.replace(/#[\w/-]+/g, '')           // Remove tags
							.replace(/📅\s*\d{4}-\d{2}-\d{2}/g, '') // Remove due dates
							.replace(/\[\[([^\]]+)\]\]/g, '$1')  // Strip [[wiki links]] to just the text
							.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Strip [markdown](links) to just the text
							.trim();

						allTasks.push({
							text: cleanText,
							done: isDone,
							dueDate,
							tags: tagMatches,
							filePath: file.path,
							lineNumber,
						});
					}
				});
			}

			console.log(`Loaded ${allTasks.length} tasks from vault`);
			setTasks(allTasks);
			setLoading(false);
		} catch (err: any) {
			console.error("Error loading tasks:", err);
			setError(`Error loading tasks: ${err.message || String(err)}`);
			setLoading(false);
		}
	}

	// Filter by context if selected
	const filteredTasks = contextFilter === "all" 
		? tasks 
		: tasks.filter(t => t.tags.some(tag => tag.includes(`#ctx/${contextFilter}`)));

	// Categorize tasks by effort tag
	const inbox = filteredTasks.filter(t => 
		!t.tags.some(tag => tag.includes("#e/"))
	);

	const quickTasks = filteredTasks.filter(t => 
		t.tags.some(tag => tag.includes("#e/quick"))
	);

	const mediumTasks = filteredTasks.filter(t => 
		t.tags.some(tag => tag.includes("#e/medium"))
	);

	const deepTasks = filteredTasks.filter(t => 
		t.tags.some(tag => tag.includes("#e/deep"))
	);

	const decisions = filteredTasks.filter(t => 
		t.tags.some(tag => tag.includes("#e/decision"))
	);

	// Calculate daily progress
	const quickComplete = quickTasks.filter(t => t.done).length;
	const mediumComplete = mediumTasks.filter(t => t.done).length;
	const decisionsComplete = decisions.filter(t => t.done).length;

	const quickTarget = 2;
	const mediumTarget = 1;
	const decisionTarget = 1;

	if (loading) {
		return (
			<div style={{
				background: "#0f0e17",
				minHeight: "100vh",
				fontFamily: "'Georgia', serif",
				color: "#e8e6f0",
				padding: "20px",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}>
				<div style={{ textAlign: "center" }}>
					<p style={{ fontSize: "16px", color: "#5a5870" }}>Loading tasks...</p>
				</div>
			</div>
		);
	}

	if (error) {
		return (
			<div style={{
				background: "#0f0e17",
				minHeight: "100vh",
				fontFamily: "'Georgia', serif",
				color: "#e8e6f0",
				padding: "20px",
			}}>
				<div style={{
					background: "linear-gradient(145deg, #2a1818, #1f1414)",
					border: "1px solid #4a2828",
					borderRadius: "14px",
					padding: "20px",
					maxWidth: "600px",
					margin: "40px auto",
				}}>
					<h2 style={{ fontSize: "18px", color: "#f87171", marginBottom: "12px" }}>⚠️ Error</h2>
					<p style={{ fontSize: "14px", color: "#c5c3d4", lineHeight: 1.6, marginBottom: "16px" }}>
						{error}
					</p>
					<button
						onClick={loadTasks}
						style={{
							background: "#2a2840",
							border: "1px solid #3a3858",
							borderRadius: "6px",
							color: "#e8e6f0",
							fontSize: "13px",
							padding: "8px 16px",
							cursor: "pointer",
							fontFamily: "inherit",
						}}
					>
						Retry
					</button>
				</div>
			</div>
		);
	}

	return (
		<div style={{
			background: "#0f0e17",
			minHeight: "100vh",
			fontFamily: "'Georgia', serif",
			color: "#e8e6f0",
			padding: "20px",
		}}>
			<div style={{ textAlign: "center", marginBottom: "20px" }}>
				<h1 style={{ fontSize: "24px", fontWeight: 400, letterSpacing: 1, margin: 0, fontStyle: "italic" }}>
					Quest Board
				</h1>
				<p style={{ fontSize: "12px", color: "#5a5870", marginTop: "8px" }}>
					Task Framework · {tasks.length} tasks loaded
				</p>

				{/* Context filter */}
				<div style={{ marginTop: "16px", display: "flex", justifyContent: "center", gap: "6px", flexWrap: "wrap" }}>
					{[
						{ value: "all", label: "All Tasks", emoji: "📋" },
						{ value: "work", label: "Work", emoji: "💼" },
						{ value: "home", label: "Home", emoji: "🏠" },
						{ value: "personal", label: "Personal", emoji: "✨" },
						{ value: "family", label: "Family", emoji: "👨‍👩‍👧‍👦" },
					].map((ctx) => (
						<button
							key={ctx.value}
							onClick={() => setContextFilter(ctx.value)}
							style={{
								background: contextFilter === ctx.value ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)",
								border: contextFilter === ctx.value ? "1px solid rgba(255,255,255,0.2)" : "1px solid rgba(255,255,255,0.08)",
								borderRadius: "6px",
								color: contextFilter === ctx.value ? "#e8e6f0" : "#5a5870",
								fontSize: "11px",
								padding: "6px 12px",
								cursor: "pointer",
								fontFamily: "inherit",
								transition: "all 0.15s",
							}}
						>
							{ctx.emoji} {ctx.label}
						</button>
					))}
				</div>
			</div>

			{/* Inbox with triage */}
			<InboxBucket
				tasks={inbox}
				onToggle={toggleTask}
				onTriage={triageTask}
			/>

			{/* Quick Quests */}
			<TaskBucket
				title="⚡ Quick Quests"
				subtitle={`${quickTasks.length} tasks · 5-30 min`}
				color="#4ade80"
				tasks={quickTasks}
				onToggle={toggleTask}
				completedCount={quickComplete}
				dailyTarget={quickTarget}
			/>

			{/* Medium Quests */}
			<TaskBucket
				title="⚔️ Medium Quests"
				subtitle={`${mediumTasks.length} tasks · 30 min - 2 hrs`}
				color="#60a5fa"
				tasks={mediumTasks}
				onToggle={toggleTask}
				completedCount={mediumComplete}
				dailyTarget={mediumTarget}
			/>

			{/* Deep Quests */}
			<TaskBucket
				title="🐉 Boss Quests"
				subtitle={`${deepTasks.length} tasks · 2+ hours`}
				color="#f87171"
				tasks={deepTasks}
				onToggle={toggleTask}
			/>

			{/* Decisions */}
			<TaskBucket
				title="🔮 Pending Decisions"
				subtitle={`${decisions.length} decisions`}
				color="#c084fc"
				tasks={decisions}
				onToggle={toggleTask}
				completedCount={decisionsComplete}
				dailyTarget={decisionTarget}
			/>

			<div style={{ marginTop: "20px", textAlign: "center" }}>
				<button
					onClick={loadTasks}
					style={{
						background: "transparent",
						border: "1px solid rgba(255,255,255,0.08)",
						borderRadius: "18px",
						color: "#5a5870",
						fontSize: "11px",
						padding: "6px 14px",
						cursor: "pointer",
						fontFamily: "inherit",
						transition: "all 0.2s",
					}}
				>
					🔄 Refresh
				</button>
			</div>
		</div>
	);
}

function TaskBucket({ title, subtitle, color, tasks, onToggle, completedCount, dailyTarget }: {
	title: string;
	subtitle: string;
	color: string;
	tasks: Task[];
	onToggle: (task: Task) => void;
	completedCount?: number;
	dailyTarget?: number;
}) {
	if (tasks.length === 0) return null;

	const hasTarget = completedCount !== undefined && dailyTarget !== undefined;
	const targetMet = hasTarget && completedCount >= dailyTarget;
	
	// INVERTED: Bright colors by default, go dark/muted when target is met
	const displayColor = targetMet ? "#5a5870" : color;  // Muted gray when complete
	const cardBg = targetMet 
		? "linear-gradient(145deg, #15141c, #121118)"  // Darker when complete
		: "linear-gradient(145deg, #1a1828, #151420)"; // Normal
	
	// Add subtle color glow when active
	const borderStyle = targetMet
		? `1px solid ${displayColor}33`
		: `1px solid ${color}66`;
	
	const boxShadow = targetMet
		? "none"
		: `0 0 20px ${color}15, inset 0 0 30px ${color}05`;

	// Sort tasks: incomplete with deadlines first (urgent → far), then no deadline, then completed
	const sortedTasks = [...tasks].sort((a, b) => {
		// Completed tasks sink to bottom
		if (a.done !== b.done) return a.done ? 1 : -1;
		
		// Among incomplete tasks, prioritize those with deadlines
		const aDays = getDaysUntil(a.dueDate);
		const bDays = getDaysUntil(b.dueDate);
		
		if (aDays === null && bDays === null) return 0;
		if (aDays === null) return 1;  // No deadline sinks below those with deadlines
		if (bDays === null) return -1;
		
		return aDays - bDays;  // Sooner deadlines float up
	});

	return (
		<div style={{
			background: cardBg,
			border: borderStyle,
			borderRadius: "12px",
			padding: "16px",
			marginBottom: "12px",
			boxShadow: boxShadow,
		}}>
			<div style={{ marginBottom: "12px" }}>
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
					<h2 style={{ fontSize: "16px", color: displayColor, margin: 0 }}>
						{title}
					</h2>
					{hasTarget && (
						<span style={{
							fontSize: "11px",
							color: targetMet ? "#4ade80" : displayColor,
							fontWeight: targetMet ? 600 : 400,
						}}>
							{completedCount}/{dailyTarget} {targetMet && "✓"}
						</span>
					)}
				</div>
				<p style={{ fontSize: "11px", color: "#5a5870", margin: 0 }}>
					{subtitle}
				</p>
			</div>

			<div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
				{sortedTasks.map((task, i) => {
					const daysUntil = getDaysUntil(task.dueDate);
					const deadlineStyle = getDeadlineStyle(daysUntil);
					
					return (
						<div
							key={i}
							style={{
								display: "flex",
								alignItems: "flex-start",
								gap: "8px",
								padding: "6px",
								borderRadius: "6px",
								background: "rgba(255,255,255,0.02)",
								border: "1px solid rgba(255,255,255,0.04)",
							}}
						>
							<div 
								onClick={() => onToggle(task)}
								style={{
									width: 14,
									height: 14,
									minWidth: 14,
									marginTop: 2,
									borderRadius: 3,
									border: `1px solid ${displayColor}44`,
									background: task.done ? displayColor : "transparent",
									cursor: "pointer",
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								{task.done && (
									<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
										<path d="M2 5L4 7L8 3" stroke="#0f0e17" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
									</svg>
								)}
							</div>
							<div style={{ flex: 1, minWidth: 0 }}>
								<span style={{
									fontSize: "12px",
									color: task.done ? "#4a4860" : "#c5c3d4",
									textDecoration: task.done ? "line-through" : "none",
									lineHeight: 1.4,
								}}>
									{task.text}
								</span>
								{task.dueDate && !task.done && (
									<span style={{
										display: "inline-block",
										marginLeft: 6,
										fontSize: 10,
										color: deadlineStyle.color,
										background: deadlineStyle.bg,
										padding: "2px 6px",
										borderRadius: 4,
										fontWeight: deadlineStyle.pulse ? 600 : 400,
										animation: deadlineStyle.pulse ? "pulse 2s ease-in-out infinite" : "none",
									}}>
										📅 {deadlineStyle.label || task.dueDate}
									</span>
								)}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}

function InboxBucket({ tasks, onToggle, onTriage }: {
	tasks: Task[];
	onToggle: (task: Task) => void;
	onTriage: (task: Task, effortTag: string) => void;
}) {
	if (tasks.length === 0) return null;

	const triageButtons = [
		{ tag: "#e/quick", label: "⏱️ Quick", color: "#4ade80" },
		{ tag: "#e/medium", label: "⏳ Medium", color: "#60a5fa" },
		{ tag: "#e/deep", label: "🕐 Deep", color: "#f87171" },
		{ tag: "#e/decision", label: "🤔 Decide", color: "#c084fc" },
	];

	return (
		<div style={{
			background: "linear-gradient(145deg, #1a1828, #151420)",
			border: "1px solid #9a98b033",
			borderRadius: "12px",
			padding: "16px",
			marginBottom: "12px",
		}}>
			<div style={{ marginBottom: "12px" }}>
				<h2 style={{ fontSize: "16px", color: "#9a98b0", margin: 0, marginBottom: "4px" }}>
					📥 Inbox
				</h2>
				<p style={{ fontSize: "11px", color: "#5a5870", margin: 0 }}>
					{tasks.length} tasks · Triage with effort tags
				</p>
			</div>

			<div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
				{tasks.map((task, i) => (
					<div
						key={i}
						style={{
							display: "flex",
							flexDirection: "column",
							gap: "6px",
							padding: "8px",
							borderRadius: "8px",
							background: "rgba(255,255,255,0.02)",
							border: "1px solid rgba(255,255,255,0.04)",
						}}
					>
						<div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
							<div 
								onClick={() => onToggle(task)}
								style={{
									width: 14,
									height: 14,
									minWidth: 14,
									marginTop: 2,
									borderRadius: 3,
									border: "1px solid #9a98b044",
									background: task.done ? "#9a98b0" : "transparent",
									cursor: "pointer",
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								{task.done && (
									<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
										<path d="M2 5L4 7L8 3" stroke="#0f0e17" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
									</svg>
								)}
							</div>
							<div style={{ flex: 1, minWidth: 0 }}>
								<span style={{
									fontSize: "12px",
									color: task.done ? "#4a4860" : "#c5c3d4",
									textDecoration: task.done ? "line-through" : "none",
									lineHeight: 1.4,
								}}>
									{task.text}
								</span>
								{task.dueDate && (
									<span style={{
										display: "inline-block",
										marginLeft: 6,
										fontSize: 10,
										color: "#fbbf24",
										background: "rgba(251,191,36,0.1)",
										padding: "1px 5px",
										borderRadius: 3,
									}}>
										📅 {task.dueDate}
									</span>
								)}
							</div>
						</div>

						{/* Triage buttons */}
						<div style={{ 
							display: "flex", 
							gap: "4px", 
							paddingLeft: "22px",
							flexWrap: "wrap",
						}}>
							{triageButtons.map((btn) => (
								<button
									key={btn.tag}
									onClick={() => onTriage(task, btn.tag)}
									style={{
										background: "rgba(255,255,255,0.03)",
										border: `1px solid ${btn.color}33`,
										borderRadius: "4px",
										color: btn.color,
										fontSize: "10px",
										padding: "3px 8px",
										cursor: "pointer",
										fontFamily: "inherit",
										transition: "all 0.15s",
									}}
									onMouseEnter={(e) => {
										e.currentTarget.style.background = `${btn.color}22`;
										e.currentTarget.style.borderColor = `${btn.color}66`;
									}}
									onMouseLeave={(e) => {
										e.currentTarget.style.background = "rgba(255,255,255,0.03)";
										e.currentTarget.style.borderColor = `${btn.color}33`;
									}}
								>
									{btn.label}
								</button>
							))}
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
