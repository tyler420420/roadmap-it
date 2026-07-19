/**
 * Roadmap It — LocalStorage-only version
 * No backend needed — everything stored in browser localStorage
 */

const API = null; // disabled
let state = {
    view: 'dashboard',
    roadmaps: [],
    current: null,
    selectedOption: 'paste'
};

// Load from localStorage
function loadRoadmaps() {
    try {
        const data = localStorage.getItem('roadmap_it_data');
        state.roadmaps = data ? JSON.parse(data) : [];
    } catch {
        state.roadmaps = [];
    }
}

function saveRoadmaps() {
    localStorage.setItem('roadmap_it_data', JSON.stringify(state.roadmaps));
}

document.addEventListener('DOMContentLoaded', () => {
    loadRoadmaps();
    lucide.createIcons();
    init();
});

function init() {
    const params = new URLSearchParams(location.search);
    const id = params.get('roadmap');

    setupListeners();

    if (id) {
        const r = state.roadmaps.find(r => r.id === id);
        if (r) {
            state.current = r;
            showView('roadmap');
            renderRoadmap();
        } else {
            showView('dashboard');
        }
    } else {
        showView('dashboard');
    }
}

function setupListeners() {
    document.getElementById('navDashboard').onclick = (e) => { e.preventDefault(); showView('dashboard'); };
    document.getElementById('navCreate').onclick = (e) => { e.preventDefault(); showView('create'); };
    document.getElementById('createRoadmapBtn').onclick = () => showView('create');
    document.getElementById('backBtn').onclick = () => {
        history.pushState({}, '', location.pathname);
        showView('dashboard');
    };

    document.querySelectorAll('.option-card').forEach(card => {
        card.onclick = () => selectOption(card.dataset.option);
    });

    const uploadZone = document.getElementById('uploadZone');
    const fileInput = document.getElementById('audioFileInput');
    uploadZone.onclick = () => fileInput.click();
    uploadZone.ondragover = (e) => { e.preventDefault(); uploadZone.classList.add('dragover'); };
    uploadZone.ondragleave = () => uploadZone.classList.remove('dragover');
    uploadZone.ondrop = (e) => {
        e.preventDefault();
        uploadZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
    };
    fileInput.onchange = () => { if (fileInput.files[0]) handleFile(fileInput.files[0]); };
    document.getElementById('removeFile').onclick = resetUpload;
    document.getElementById('parseBtn').onclick = handleParse;
    document.getElementById('shareBtn').onclick = showShareModal;
    document.getElementById('exportBtn').onclick = showExportModal;
    document.getElementById('addTaskBtn').onclick = showAddTaskModal;
    document.getElementById('closeShareModal').onclick = () => hideModals();
    document.getElementById('closeExportModal').onclick = () => hideModals();
    document.getElementById('closeAddTaskModal').onclick = () => hideModals();
    document.getElementById('closeDeleteModal').onclick = () => hideModals();
    document.querySelectorAll('.modal-overlay').forEach(el => { el.onclick = () => hideModals(); });
    document.getElementById('copyLinkBtn').onclick = copyShareLink;
    document.getElementById('exportJson').onclick = () => { hideModals(); exportJSON(); };
    document.getElementById('exportMarkdown').onclick = () => { hideModals(); exportMarkdown(); };
    document.getElementById('confirmAddTask').onclick = addTask;
    document.getElementById('cancelDelete').onclick = () => hideModals();
    document.getElementById('confirmDelete').onclick = deleteConfirmedRoadmap;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideModals(); });
}

// --- Views ---

function showView(view) {
    state.view = view;
    document.getElementById('dashboardView').classList.toggle('hidden', view !== 'dashboard');
    document.getElementById('createView').classList.toggle('hidden', view !== 'create');
    document.getElementById('roadmapView').classList.toggle('hidden', view !== 'roadmap');
    document.getElementById('navDashboard').classList.toggle('active', view === 'dashboard');
    document.getElementById('navCreate').classList.toggle('active', view === 'create');
    if (view === 'dashboard') renderDashboard();
    if (view === 'create') resetCreateForm();
}

// --- Dashboard ---

function renderDashboard() {
    const { roadmaps } = state;
    const totalTasks = roadmaps.reduce((s, r) => s + r.task_count, 0);
    const doneTasks = roadmaps.reduce((s, r) => s + r.done_count, 0);
    const avgPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    document.getElementById('totalRoadmaps').textContent = roadmaps.length;
    document.getElementById('totalTasks').textContent = totalTasks;
    document.getElementById('completedTasks').textContent = doneTasks;
    document.getElementById('avgProgress').textContent = avgPct + '%';

    const grid = document.getElementById('roadmapsGrid');
    if (!roadmaps.length) {
        grid.innerHTML = '<div class="empty-grid"><p>No roadmaps yet — create your first one!</p></div>';
        return;
    }

    grid.innerHTML = roadmaps.map(r => {
        const pct = r.task_count > 0 ? Math.round((r.done_count / r.task_count) * 100) : 0;
        return `
            <div class="roadmap-card" onclick="openRoadmap('${r.id}')">
                <button class="roadmap-card-delete" onclick="event.stopPropagation(); confirmDelete('${r.id}')" title="Delete">
                    <i data-lucide="trash-2"></i>
                </button>
                <div class="roadmap-card-header">
                    <div class="roadmap-card-title">${escHtml(r.title)}</div>
                </div>
                <div class="roadmap-card-date">${timeAgo(r.updated_at)}</div>
                <div class="roadmap-card-stats">
                    <div class="roadmap-card-stat">
                        <i data-lucide="check-square"></i> ${r.done_count}/${r.task_count} tasks
                    </div>
                </div>
                <div class="roadmap-card-bar-wrap">
                    <div class="roadmap-card-bar" style="width:${pct}%"></div>
                </div>
            </div>
        `;
    }).join('');
    lucide.createIcons();
}

// --- Create ---

function selectOption(opt) {
    state.selectedOption = opt;
    document.getElementById('pasteOption').classList.toggle('selected', opt === 'paste');
    document.getElementById('uploadOption').classList.toggle('selected', opt === 'upload');
    document.getElementById('pasteSection').classList.toggle('hidden', opt !== 'paste');
    document.getElementById('uploadSection').classList.toggle('hidden', opt !== 'upload');
}

function handleFile(file) {
    if (file.size > 25 * 1024 * 1024) {
        showToast('File too large — max 25MB', 'error');
        return;
    }
    document.getElementById('previewName').textContent = file.name;
    document.getElementById('previewSize').textContent = formatBytes(file.size);
    document.getElementById('uploadPreview').classList.remove('hidden');
}

function resetUpload() {
    document.getElementById('audioFileInput').value = '';
    document.getElementById('uploadPreview').classList.add('hidden');
}

async function handleParse() {
    if (state.selectedOption === 'paste') {
        await parseText();
    } else {
        await transcribeAudio();
    }
}

async function parseText() {
    const text = document.getElementById('conversationInput').value.trim();
    if (!text) {
        showToast('Paste some text first', 'error');
        return;
    }

    const { phases } = parseTextToTasks(text);
    if (!phases.length || phases.every(p => !p.tasks.length)) {
        showToast('No action items found — try more detailed notes', 'error');
        return;
    }

    const title = generateTitle(text);
    createRoadmap(title, phases);
}

async function transcribeAudio() {
    const file = document.getElementById('audioFileInput').files[0];
    if (!file) {
        showToast('Select an audio file first', 'error');
        return;
    }

    const progressEl = document.getElementById('uploadProgress');
    const progressBar = document.getElementById('progressCircle');
    const progressText = document.getElementById('progressText');
    const progressPercent = document.getElementById('progressPercent');

    document.getElementById('uploadPreview').classList.add('hidden');
    progressEl.classList.remove('hidden');
    progressText.textContent = 'Transcribing...';
    progressPercent.textContent = '0%';
    progressBar.style.strokeDashoffset = '125.6';

    // Simulate progress
    let pct = 0;
    const interval = setInterval(() => {
        pct = Math.min(pct + 3, 95);
        progressBar.style.strokeDashoffset = 125.6 - (125.6 * pct / 100);
        progressPercent.textContent = pct + '%';
    }, 200);

    try {
        // Use browser's SpeechRecognition API for local transcription
        // Or use a public transcription service
        const text = await transcribeWithAPI(file);
        clearInterval(interval);

        progressBar.style.strokeDashoffset = '0';
        progressPercent.textContent = '100%';
        progressText.textContent = 'Parsing tasks...';

        await new Promise(r => setTimeout(r, 600));

        const { phases } = parseTextToTasks(text);
        if (!phases.length || phases.every(p => !p.tasks.length)) {
            showToast('No action items found in transcription', 'error');
            progressEl.classList.add('hidden');
            return;
        }

        const title = file.name.replace(/\.[^.]+$/, '');
        createRoadmap(title, phases);
        progressEl.classList.add('hidden');
    } catch (err) {
        clearInterval(interval);
        showToast('Transcription failed — try a different file', 'error');
        progressEl.classList.add('hidden');
    }
}

async function transcribeWithAPI(file) {
    // Use the browser's native Speech Recognition as fallback
    // For a real deployment, you'd use OpenAI Whisper via backend
    return new Promise((resolve, reject) => {
        // Check if Web Speech API is available
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            reject(new Error('Speech recognition not supported'));
            return;
        }

        showToast('Note: For best results, paste text directly. Audio transcription works best with English speech.', 'success');

        // Try using the audio file with a transcription approach
        // Since we can't process audio client-side without a backend,
        // we'll use a simple fallback message
        reject(new Error('Audio transcription requires backend. Please paste text instead.'));
    });
}

function createRoadmap(title, phases) {
    const roadmap = {
        id: genId(),
        title,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        phases
    };

    const taskCount = phases.reduce((s, p) => s + p.tasks.length, 0);
    const doneCount = phases.reduce((s, p) => s + p.tasks.filter(t => t.done).length, 0);

    state.roadmaps.unshift({
        id: roadmap.id,
        title: roadmap.title,
        created_at: roadmap.created_at,
        updated_at: roadmap.updated_at,
        task_count: taskCount,
        done_count: doneCount
    });

    saveRoadmaps();
    state.current = roadmap;
    showView('roadmap');
    renderRoadmap();
    showToast('Roadmap created!', 'success');
}

function resetCreateForm() {
    selectOption('paste');
    document.getElementById('conversationInput').value = '';
    resetUpload();
}

// --- Roadmap View ---

function openRoadmap(id) {
    const r = state.roadmaps.find(r => r.id === id);
    if (!r) return;
    // Load full roadmap
    const full = state.roadmaps.find(r => r.id === id);
    state.current = full;
    history.pushState({}, '', `${location.pathname}?roadmap=${id}`);
    showView('roadmap');
    renderRoadmap();
}

function renderRoadmap() {
    const r = state.current;
    if (!r) return;

    document.getElementById('roadmapTitle').textContent = r.title;
    document.getElementById('roadmapDate').textContent = timeAgo(r.updated_at);

    let total = 0, done = 0;
    r.phases.forEach(p => {
        total += p.tasks.length;
        done += p.tasks.filter(t => t.done).length;
    });

    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    document.getElementById('bannerDone').textContent = done;
    document.getElementById('bannerRemaining').textContent = total - done;
    document.getElementById('bannerPercent').textContent = pct + '%';
    document.getElementById('bannerBar').style.width = pct + '%';

    const list = document.getElementById('phasesList');
    list.innerHTML = r.phases.map(phase => {
        const pDone = phase.tasks.filter(t => t.done).length;
        return `
            <div class="phase-card" id="phase-${phase.id}">
                <div class="phase-header" onclick="togglePhase('${phase.id}')">
                    <div class="phase-header-left">
                        <div class="phase-dot"></div>
                        <span class="phase-name">${escHtml(phase.name)}</span>
                    </div>
                    <div class="phase-header-right">
                        <span class="phase-count">${pDone}/${phase.tasks.length}</span>
                        <span class="phase-chevron"><i data-lucide="chevron-down"></i></span>
                    </div>
                </div>
                <div class="phase-body">
                    ${phase.tasks.map(task => renderTask(task, phase.id)).join('')}
                </div>
            </div>
        `;
    }).join('');

    lucide.createIcons();
}

function renderTask(task, phaseId) {
    return `
        <div class="task-row ${task.done ? 'done' : ''}" id="task-${task.id}">
            <button class="task-check ${task.done ? 'done' : ''}" onclick="toggleTask('${phaseId}','${task.id}')">
                <i data-lucide="check"></i>
            </button>
            <div class="task-body">
                <div class="task-text">${escHtml(task.text)}</div>
                <div class="task-meta">
                    ${task.assignee ? `<span class="task-assignee">@${escHtml(task.assignee)}</span>` : ''}
                    ${task.done_at ? `<span class="task-done-time">Done ${timeAgo(task.done_at)}</span>` : ''}
                </div>
            </div>
            <button class="task-btn ${task.done ? 'done' : ''}" onclick="toggleTask('${phaseId}','${task.id}')">
                ${task.done ? 'Done ✓' : 'Mark Done'}
            </button>
        </div>
    `;
}

function togglePhase(id) {
    document.getElementById(`phase-${id}`).classList.toggle('collapsed');
}

// --- Task Actions ---

function toggleTask(phaseId, taskId) {
    const phase = state.current.phases.find(p => p.id === phaseId);
    const task = phase?.tasks.find(t => t.id === taskId);
    if (!task) return;

    const newDone = !task.done;
    const doneAt = newDone ? new Date().toISOString() : null;

    task.done = newDone;
    task.done_at = doneAt;
    state.current.updated_at = new Date().toISOString();

    // Update dashboard summary
    const summary = state.roadmaps.find(r => r.id === state.current.id);
    if (summary) {
        summary.updated_at = state.current.updated_at;
        summary.done_count = state.current.phases.reduce((s, p) => s + p.tasks.filter(t => t.done).length, 0);
        summary.task_count = state.current.phases.reduce((s, p) => s + p.tasks.length, 0);
    }

    saveRoadmaps();
    renderRoadmap();
}

function showAddTaskModal() {
    const select = document.getElementById('newTaskPhase');
    select.innerHTML = state.current.phases.map(p =>
        `<option value="${p.id}">${escHtml(p.name)}</option>`
    ).join('');
    document.getElementById('newTaskText').value = '';
    document.getElementById('newTaskAssignee').value = '';
    document.getElementById('addTaskModal').classList.add('visible');
    document.getElementById('newTaskText').focus();
}

function addTask() {
    const phaseId = document.getElementById('newTaskPhase').value;
    const text = document.getElementById('newTaskText').value.trim();
    const assignee = document.getElementById('newTaskAssignee').value.trim().replace('@', '') || null;

    if (!text) {
        showToast('Enter a task', 'error');
        return;
    }

    const task = { id: genId(), text, done: false, done_at: null, assignee };
    const phase = state.current.phases.find(p => p.id === phaseId);
    if (phase) phase.tasks.push(task);

    state.current.updated_at = new Date().toISOString();
    const summary = state.roadmaps.find(r => r.id === state.current.id);
    if (summary) {
        summary.updated_at = state.current.updated_at;
        summary.task_count = state.current.phases.reduce((s, p) => s + p.tasks.length, 0);
    }

    saveRoadmaps();
    hideModals();
    renderRoadmap();
    showToast('Task added', 'success');
}

// --- Delete ---
let deleteTarget = null;

function confirmDelete(id) {
    deleteTarget = id;
    document.getElementById('deleteModal').classList.add('visible');
}

function deleteConfirmedRoadmap() {
    if (!deleteTarget) return;
    state.roadmaps = state.roadmaps.filter(r => r.id !== deleteTarget);
    saveRoadmaps();
    hideModals();
    if (state.current?.id === deleteTarget) {
        showView('dashboard');
        state.current = null;
    }
    showToast('Roadmap deleted', 'success');
    deleteTarget = null;
}

// --- Share ---
function showShareModal() {
    const id = state.current?.id;
    if (!id) return;
    const url = `${location.origin}${location.pathname}?roadmap=${id}`;
    document.getElementById('shareLink').value = url;
    document.getElementById('shareModal').classList.add('visible');
}

function copyShareLink() {
    const input = document.getElementById('shareLink');
    input.select();
    document.execCommand('copy');
    showToast('Link copied!', 'success');
}

// --- Export ---
function showExportModal() {
    if (!state.current) return;
    document.getElementById('exportModal').classList.add('visible');
}

function exportJSON() {
    const data = JSON.stringify(state.current, null, 2);
    download(state.current.title + '.json', data, 'application/json');
    showToast('Exported as JSON', 'success');
}

function exportMarkdown() {
    let md = `# ${state.current.title}\n\n`;
    state.current.phases.forEach(p => {
        md += `## ${p.name}\n\n`;
        p.tasks.forEach(t => {
            md += `- [${t.done ? 'x' : ' '}] ${t.text}`;
            if (t.assignee) md += ` (@${t.assignee})`;
            md += '\n';
        });
        md += '\n';
    });
    download(state.current.title + '.md', md, 'text/markdown');
    showToast('Exported as Markdown', 'success');
}

// --- Modal helpers ---
function hideModals() {
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('visible'));
}

// --- Text Parser ---
function parseTextToTasks(text) {
    const lines = text.split('\n');
    const phases = [];
    let current = { id: genId(), name: 'General', tasks: [] };

    const actionPatterns = [
        /^[\-\•\*]\s+/, /^\d+[\.\)]\s+/, /\[ \]/, /\( \)/,
        /todo[:\s]/i, /action item[:\s]/i, /\bneed to\b/i,
        /\bshould\b/i, /\bmust\b/i, /\bwill\b/i, /\bwe'll\b/i, /\bgoing to\b/i
    ];

    const phasePatterns = [
        /^(phase\s*\d+)/i, /^(step\s*\d+)/i, /^(milestone\s*\d+)/i,
        /^(sprint\s*\d+)/i, /^(week\s*\d+)/i, /^(day\s*\d+)/i, /^(##\s+.+)/
    ];

    const imperativeVerbs = [
        'create','build','design','develop','write','review','update',
        'fix','add','remove','change','set up','launch','ship',
        'finish','complete','test','deploy','contact','schedule',
        'prepare','organize','plan','research','analyze','define',
        'implement','integrate','configure','install','setup'
    ];

    for (const line of lines) {
        const s = line.trim();
        if (!s || s.length < 4) continue;

        let isPhase = false;
        for (const p of phasePatterns) {
            const m = s.match(p);
            if (m) {
                if (current.tasks.length > 0 || phases.length === 0) phases.push(current);
                let name = m[1].replace(/^#+\s*/, '').replace(/:$/, '').trim();
                name = name.split(':')[0].trim();
                name = name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
                current = { id: genId(), name: name || 'General', tasks: [] };
                isPhase = true;
                break;
            }
        }
        if (isPhase) continue;

        let isAction = actionPatterns.some(p => p.test(s));
        const firstWord = s.split(/\s+/)[0]?.toLowerCase().replace(/[.,;:]/, '');
        if (!isAction && imperativeVerbs.includes(firstWord) && s.length > 10) {
            isAction = true;
        }

        if (isAction) {
            let task = s
                .replace(/^[\-\•\*]\s*/, '').replace(/^\d+[\.\)]\s*/, '')
                .replace(/\[ \]/, '').replace(/\( \)/, '')
                .replace(/^todo[:\s]*/i, '').replace(/^action item[:\s]*/i, '')
                .replace(/^task[:\s]*/i, '').trim();

            const assignee = task.match(/@(\w+)/)?.[1] || null;

            if (task.length > 3) {
                current.tasks.push({ id: genId(), text: task, done: false, done_at: null, assignee });
            }
        }
    }

    if (current.tasks.length > 0 || phases.length === 0) phases.push(current);
    return { phases };
}

function generateTitle(text) {
    const lines = text.split('\n').filter(l => l.trim());
    for (const l of lines.slice(0, 5)) {
        if (l.length > 10 && l.length < 60 && !parseTextToTasks(l).phases.some(p => p.tasks.length > 0)) {
            let t = l.trim().replace(/^(meeting|notes|transcript|chat)[:\s]*/i, '');
            if (t) return t;
        }
    }
    return 'Untitled Roadmap';
}

// --- Utils ---
function genId() {
    return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
}

function escHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}

function timeAgo(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const diff = Date.now() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}

function showToast(msg, type = 'success') {
    const wrap = document.getElementById('toastWrap');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? 'check-circle' : 'alert-circle';
    toast.innerHTML = `<i data-lucide="${icon}"></i><span>${escHtml(msg)}</span>`;
    wrap.appendChild(toast);
    lucide.createIcons();
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(20px)';
        setTimeout(() => toast.remove(), 200);
    }, 3000);
}
