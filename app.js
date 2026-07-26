/**
 * Roadmap It — Frontend with AI Summarization
 */

let state = {
    view: 'dashboard',
    roadmaps: [],
    current: null,
    apiKey: localStorage.getItem('roadmapit_apikey') || '',
    apiProvider: localStorage.getItem('roadmapit_provider') || 'groq',
    uploadedText: '',
    uploadedAudio: null,
    mediaRecorder: null,
    recordingChunks: [],
    recordingStartTime: null,
    recordingTimer: null
};

document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    init();
});

function init() {
    // Restore AI key
    if (state.apiKey) {
        document.getElementById('aiKeyInput').value = state.apiKey;
    }

    const params = new URLSearchParams(location.search);
    const id = params.get('roadmap');
    loadRoadmaps();

    if (id) {
        const r = state.roadmaps.find(r => r.id === id);
        if (r) openRoadmap(id);
        else showView('dashboard');
    } else {
        showView('dashboard');
    }

    setupListeners();
}

function setupListeners() {
    // Nav
    document.getElementById('navDashboard').onclick = e => { e.preventDefault(); showView('dashboard'); };
    document.getElementById('navCreate').onclick = e => { e.preventDefault(); showView('create'); };
    document.getElementById('navSettings').onclick = () => { document.getElementById('settingsModal').classList.add('visible'); lucide.createIcons(); };
    document.getElementById('createRoadmapBtn').onclick = () => showView('create');
    document.getElementById('backBtn').onclick = () => { history.pushState({}, '', location.pathname); showView('dashboard'); };

    // Upload text file zone
    const textZone = document.getElementById('uploadTextZone');
    const textInput = document.getElementById('fileTextInput');
    textZone.onclick = () => textInput.click();
    textZone.ondragover = e => { e.preventDefault(); textZone.classList.add('dragover'); };
    textZone.ondragleave = () => textZone.classList.remove('dragover');
    textZone.ondrop = e => { e.preventDefault(); textZone.classList.remove('dragover'); if (e.dataTransfer.files[0]) handleTextFile(e.dataTransfer.files[0]); };
    textInput.onchange = () => { if (textInput.files[0]) handleTextFile(textInput.files[0]); };
    document.getElementById('removeTextFile').onclick = () => { textInput.value = ''; document.getElementById('textFilePreview').classList.add('hidden'); state.uploadedText = ''; };

    // Upload audio file zone
    const audioZone = document.getElementById('uploadAudioZone');
    const audioInput = document.getElementById('fileAudioInput');
    audioZone.onclick = () => audioInput.click();
    audioZone.ondragover = e => { e.preventDefault(); audioZone.classList.add('dragover'); };
    audioZone.ondragleave = () => audioZone.classList.remove('dragover');
    audioZone.ondrop = e => { e.preventDefault(); audioZone.classList.remove('dragover'); if (e.dataTransfer.files[0]) handleAudioFile(e.dataTransfer.files[0]); };
    audioInput.onchange = () => { if (audioInput.files[0]) handleAudioFile(audioInput.files[0]); };
    document.getElementById('removeAudioFile').onclick = () => { audioInput.value = ''; document.getElementById('audioFilePreview').classList.add('hidden'); state.uploadedAudio = null; };

    // Parse button
    document.getElementById('parseBtn').onclick = handleGenerate;

    // Modals
    document.querySelectorAll('.modal-overlay').forEach(el => el.onclick = hideModals);
    document.getElementById('closeShareModal')?.addEventListener('click', hideModals);
    document.getElementById('closeExportModal')?.addEventListener('click', hideModals);
    document.getElementById('closeAddTaskModal')?.addEventListener('click', hideModals);
    document.getElementById('closeDeleteModal')?.addEventListener('click', hideModals);
    document.getElementById('closeSettingsModal')?.addEventListener('click', hideModals);

    document.getElementById('confirmAddTask').onclick = addTask;
    document.getElementById('cancelDelete').onclick = hideModals;
    document.getElementById('confirmDelete').onclick = deleteConfirmedRoadmap;

    // Settings
    document.getElementById('saveApiKey').onclick = saveApiKey;
    document.getElementById('exportAllData').onclick = exportAllData;

    document.addEventListener('keydown', e => { if (e.key === 'Escape') hideModals(); });
}

// --- Views ---
function showView(view) {
    state.view = view;
    document.getElementById('dashboardView').classList.toggle('hidden', view !== 'dashboard');
    document.getElementById('createView').classList.toggle('hidden', view !== 'create');
    document.getElementById('roadmapView').classList.toggle('hidden', view !== 'roadmap');
    document.getElementById('navDashboard').classList.toggle('active', view === 'dashboard');
    document.getElementById('navCreate').classList.toggle('active', view === 'create');
    if (view === 'create') resetCreateForm();
    // Close sidebar on mobile when navigating
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarOverlay').classList.remove('visible');
}

// --- Mobile Sidebar ---
function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    sidebar.classList.toggle('open');
    overlay.classList.toggle('visible');
}

// --- File Handling ---
function setInputMethod(method) {
    state.inputMethod = method;
    document.getElementById('methodPaste').classList.toggle('selected', method === 'paste');
    document.getElementById('methodUpload').classList.toggle('selected', method === 'upload');
    document.getElementById('pasteSection').classList.toggle('hidden', method !== 'paste');
    document.getElementById('uploadSection').classList.toggle('hidden', method !== 'upload');
}

async function handleFileAttach(file) {
    const text = await readFileAsText(file);
    const textarea = document.getElementById('conversationInput');
    textarea.value = (textarea.value ? textarea.value + '\n\n' : '') + text;
    document.getElementById('attachedFileName').textContent = '✓ ' + file.name;
}

async function handleUploadFile(file) {
    document.getElementById('previewName').textContent = file.name;
    document.getElementById('previewSize').textContent = formatBytes(file.size);
    document.getElementById('uploadPreview').classList.remove('hidden');

    // Set appropriate icon
    const icon = document.querySelector('#uploadPreview .preview-icon i');
    if (file.type.startsWith('audio/')) {
        icon.setAttribute('data-lucide', 'music');
    } else {
        icon.setAttribute('data-lucide', 'file-text');
    }
    lucide.createIcons();

    // Read content for text files
    if (file.type.startsWith('text/') || file.name.match(/\.(txt|md)$/i)) {
        state.attachedText = await readFileAsText(file);
    } else if (file.type.startsWith('audio/')) {
        state.attachedText = '[Audio file - transcription requires backend API]';
        showToast('Audio files require a backend for transcription. Paste the transcript text instead.', 'error');
    } else {
        state.attachedText = '[File attached - content preview not available]';
    }
}

function readFileAsText(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.onerror = reject;
        reader.readAsText(file);
    });
}

function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

// --- AI Section ---
function toggleAI() {
    state.aiEnabled = !state.aiEnabled;
    document.getElementById('aiSection').classList.toggle('enabled', state.aiEnabled);
}

function updateAPIStatus() {
    const status = document.getElementById('aiKeyStatus');
    const apiStatus = document.getElementById('apiStatus');
    if (state.apiKey) {
        status.textContent = '✓ API key configured — AI summarization ready';
        status.style.color = 'var(--green)';
        apiStatus.textContent = 'AI ready (Groq)';
    } else {
        status.textContent = 'Add your Groq API key to enable AI summarization';
        status.style.color = 'var(--text-3)';
        apiStatus.textContent = 'Local mode';
    }
}

function saveApiKey() {
    const key = document.getElementById('settingsApiKey').value.trim();
    if (!key) {
        showToast('Please enter an API key', 'error');
        return;
    }
    state.apiKey = key;
    localStorage.setItem('roadmapit_apikey', key);
    updateAPIStatus();
    document.getElementById('aiKeyInput').value = key;
    document.getElementById('settingsStatus').textContent = '✓ API key saved!';
    setTimeout(() => { document.getElementById('settingsModal').classList.remove('visible'); }, 800);
    showToast('API key saved!', 'success');
}

// --- Generate Roadmap ---
async function handleGenerate() {
    const pasteText = document.getElementById('conversationInput').value.trim();
    const textParts = [];

    if (pasteText) textParts.push(pasteText);
    if (state.uploadedText) textParts.push(state.uploadedText);
    if (state.uploadedAudio) textParts.push('[Audio recording attached — paste the transcript below or enter text above]');

    if (textParts.length === 0) {
        showToast('Add some text — paste it, upload a text file, or include an audio file with transcript', 'error');
        return;
    }

    const text = textParts.join('\n\n');

    const btn = document.getElementById('parseBtn');
    const btnText = document.getElementById('parseBtnText');
    btn.disabled = true;
    btnText.textContent = 'Generating...';

    try {
        let result;

        if (state.apiKey) {
            result = await aiSummarize(text);
        } else {
            result = patternBasedParse(text);
        }

        if (!result.phases.length || result.phases.every(p => !p.tasks.length)) {
            showToast('No action items found — try more detailed notes', 'error');
            return;
        }

        createRoadmap(result.title || 'Untitled Roadmap', result.phases, result.summary || '');

    } catch (err) {
        console.error(err);
        showToast(err.message || 'Generation failed', 'error');
    } finally {
        btn.disabled = false;
        btnText.textContent = 'Generate Roadmap';
    }
}

function handleTextFile(file) {
    const preview = document.getElementById('textFilePreview');
    document.getElementById('textFileName').textContent = file.name;
    document.getElementById('textFileSize').textContent = formatBytes(file.size);
    preview.classList.remove('hidden');

    const reader = new FileReader();
    reader.onload = e => { state.uploadedText = e.target.result; };
    reader.readAsText(file);
}

function handleAudioFile(file) {
    const preview = document.getElementById('audioFilePreview');
    document.getElementById('audioFileName').textContent = file.name;
    document.getElementById('audioFileSize').textContent = formatBytes(file.size);
    preview.classList.remove('hidden');
    state.uploadedAudio = file;
    showToast('Audio loaded — paste the transcript in the text area above', 'info');
}

// --- Audio Recorder ---
async function toggleRecording() {
    if (state.mediaRecorder && state.mediaRecorder.state === 'recording') {
        stopRecording();
    } else {
        await startRecording();
    }
}

async function startRecording() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
        state.recordingChunks = [];
        state.mediaRecorder = recorder;
        recorder.ondataavailable = e => { if (e.data.size > 0) state.recordingChunks.push(e.data); };
        recorder.onstop = () => {
            const blob = new Blob(state.recordingChunks, { type: 'audio/webm' });
            const file = new File([blob], `recording-${Date.now()}.webm`, { type: 'audio/webm' });
            state.uploadedAudio = file;
            document.getElementById('audioFileName').textContent = file.name;
            document.getElementById('audioFileSize').textContent = formatBytes(file.size);
            document.getElementById('audioFilePreview').classList.remove('hidden');
            stream.getTracks().forEach(t => t.stop());
            showToast('Recording saved — paste the transcript in the text area above', 'info');
        };
        recorder.start();
        state.recordingStartTime = Date.now();

        const btn = document.getElementById('recorderBtn');
        const icon = document.getElementById('recorderIcon');
        const status = document.getElementById('recorderStatus');
        btn.classList.add('recording');
        icon.setAttribute('data-lucide', 'square');
        status.textContent = 'Recording...';
        status.classList.add('active');
        document.getElementById('recorderBtnText').textContent = 'Stop';
        lucide.createIcons();

        state.recordingTimer = setInterval(() => {
            const elapsed = Math.floor((Date.now() - state.recordingStartTime) / 1000);
            const m = Math.floor(elapsed / 60);
            const s = elapsed % 60;
            document.getElementById('recorderTimer').textContent = `${m}:${s.toString().padStart(2, '0')}`;
        }, 1000);
    } catch (err) {
        showToast('Microphone access denied — please allow mic permissions', 'error');
    }
}

function stopRecording() {
    if (state.mediaRecorder) {
        state.mediaRecorder.stop();
        clearInterval(state.recordingTimer);
        const btn = document.getElementById('recorderBtn');
        const icon = document.getElementById('recorderIcon');
        const status = document.getElementById('recorderStatus');
        btn.classList.remove('recording');
        icon.setAttribute('data-lucide', 'mic');
        status.textContent = 'Stopped';
        status.classList.remove('active');
        document.getElementById('recorderBtnText').textContent = 'Record';
        lucide.createIcons();
    }
}

// --- AI Summarization via Groq ---
async function aiSummarize(text) {
    const apiKey = state.apiKey;
    const provider = state.apiProvider;

    const systemPrompt = `You are a project planning assistant. Analyze the given conversation/text and extract actionable roadmap items.

Output ONLY valid JSON in this exact format (no markdown, no explanation):
{
  "title": "A short descriptive roadmap title (max 60 chars)",
  "phases": [
    {
      "name": "Phase 1: Discovery",
      "tasks": [
        {"text": "Specific action item", "assignee": null},
        {"text": "Another task", "assignee": "john"}
      ]
    }
  ],
  "summary": "2-3 sentence summary of the conversation"
}

Rules:
- Extract ALL implied and explicit action items, decisions, and commitments
- Group related items into logical phases (max 5 phases)
- Extract @mentions or names as assignees
- Be specific and actionable — "Schedule kickoff meeting" not "Do things"
- Include key decisions and blockers as tasks
- Max 15 tasks total across all phases
- Use null for assignee if no one is mentioned`;

    const userPrompt = `Analyze this and create a roadmap:\n\n${text.slice(0, 8000)}`;

    let url, model;
    if (provider === 'groq') {
        url = 'https://api.groq.com/openai/v1/chat/completions';
        model = 'llama-3.3-70b-versatile';
    } else {
        throw new Error('Unknown provider');
    }

    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ],
            temperature: 0.2,
            max_tokens: 2000
        })
    });

    if (response.status === 401) throw new Error('Invalid API key — check your Groq key');
    if (response.status === 429) throw new Error('Rate limited — try again in a moment');
    if (!response.ok) throw new Error('AI service error: ' + response.status);

    const data = await response.json();
    const content = data.choices[0].message.content.trim();

    // Extract JSON
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Could not parse AI response');

    const parsed = JSON.parse(jsonMatch[0]);

    // Add IDs
    for (const phase of parsed.phases) {
        phase.id = genId();
        for (const task of phase.tasks) {
            task.id = genId();
            task.done = false;
            task.done_at = null;
        }
    }

    return parsed;
}

// --- Pattern-Based Parse (fallback) ---
function patternBasedParse(text) {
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

    // Generate title
    const titleLines = text.split('\n').filter(l => l.trim());
    let title = 'Untitled Roadmap';
    for (const l of titleLines.slice(0, 5)) {
        if (l.length > 10 && l.length < 60 && !patternBasedParse(l).phases.some(p => p.tasks.length > 0)) {
            let t = l.trim().replace(/^(meeting|notes|transcript|chat)[:\s]*/i, '');
            if (t) { title = t; break; }
        }
    }

    return { title, phases, summary: '' };
}

// --- Roadmap CRUD ---
function loadRoadmaps() {
    try {
        const data = localStorage.getItem('roadmapit_data');
        state.roadmaps = data ? JSON.parse(data) : [];
        renderDashboard();
    } catch {
        state.roadmaps = [];
    }
}

function saveRoadmaps() {
    localStorage.setItem('roadmapit_data', JSON.stringify(state.roadmaps));
}

function createRoadmap(title, phases, summary = '') {
    const roadmap = {
        id: genId(),
        title,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        phases,
        summary
    };

    const taskCount = phases.reduce((s, p) => s + p.tasks.length, 0);
    const doneCount = phases.reduce((s, p) => s + p.tasks.filter(t => t.done).length, 0);

    state.roadmaps.unshift({
        id: roadmap.id, title: roadmap.title,
        created_at: roadmap.created_at, updated_at: roadmap.updated_at,
        task_count: taskCount, done_count: doneCount
    });

    saveRoadmaps();
    state.current = roadmap;
    showView('roadmap');
    renderRoadmap();
    showToast('Roadmap created!', 'success');
}

function openRoadmap(id) {
    const summary = state.roadmaps.find(r => r.id === id);
    // Load full data from stored roadmaps
    const full = state.roadmaps.find(r => r.id === id);
    if (!full) return;
    state.current = full;
    history.pushState({}, '', `${location.pathname}?roadmap=${id}`);
    showView('roadmap');
    renderRoadmap();
}

function renderDashboard() {
    const { roadmaps } = state;
    const totalTasks = roadmaps.reduce((s, r) => s + (r.task_count || 0), 0);
    const doneTasks = roadmaps.reduce((s, r) => s + (r.done_count || 0), 0);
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
                <div class="roadmap-card-title">${escHtml(r.title)}</div>
                <div class="roadmap-card-date">${timeAgo(r.updated_at)}</div>
                <div class="roadmap-card-stats">
                    <div class="roadmap-card-stat">
                        <i data-lucide="check-square"></i> ${r.done_count || 0}/${r.task_count || 0} tasks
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

function renderRoadmap() {
    const r = state.current;
    if (!r) return;

    document.getElementById('roadmapTitle').textContent = r.title;
    document.getElementById('roadmapDate').textContent = timeAgo(r.updated_at);

    // Summary banner
    const summaryBanner = document.getElementById('summaryBanner');
    if (r.summary) {
        summaryBanner.classList.remove('hidden');
        document.getElementById('summaryText').textContent = r.summary;
    } else {
        summaryBanner.classList.add('hidden');
    }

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
                    ${phase.tasks.map(task => `
                        <div class="task-row ${task.done ? 'done' : ''}" id="task-${task.id}">
                            <button class="task-check ${task.done ? 'done' : ''}" onclick="toggleTask('${phase.id}','${task.id}')">
                                <i data-lucide="check"></i>
                            </button>
                            <div class="task-body">
                                <div class="task-text">${escHtml(task.text)}</div>
                                <div class="task-meta">
                                    ${task.assignee ? `<span class="task-assignee">@${escHtml(task.assignee)}</span>` : ''}
                                    ${task.done_at ? `<span class="task-done-time">Done ${timeAgo(task.done_at)}</span>` : ''}
                                </div>
                            </div>
                            <button class="task-btn ${task.done ? 'done' : ''}" onclick="toggleTask('${phase.id}','${task.id}')">
                                ${task.done ? 'Done ✓' : 'Mark Done'}
                            </button>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }).join('');
    lucide.createIcons();
}

function togglePhase(id) {
    document.getElementById(`phase-${id}`).classList.toggle('collapsed');
}

function toggleTask(phaseId, taskId) {
    const phase = state.current.phases.find(p => p.id === phaseId);
    const task = phase?.tasks.find(t => t.id === taskId);
    if (!task) return;

    task.done = !task.done;
    task.done_at = task.done ? new Date().toISOString() : null;
    state.current.updated_at = new Date().toISOString();

    const summary = state.roadmaps.find(r => r.id === state.current.id);
    if (summary) {
        summary.updated_at = state.current.updated_at;
        summary.done_count = state.current.phases.reduce((s, p) => s + p.tasks.filter(t => t.done).length, 0);
        summary.task_count = state.current.phases.reduce((s, p) => s + p.tasks.length, 0);
    }

    saveRoadmaps();
    renderRoadmap();
}

// --- Task Add / Delete ---
function showAddTaskModal() {
    const select = document.getElementById('newTaskPhase');
    select.innerHTML = state.current.phases.map(p => `<option value="${p.id}">${escHtml(p.name)}</option>`).join('');
    document.getElementById('newTaskText').value = '';
    document.getElementById('newTaskAssignee').value = '';
    document.getElementById('addTaskModal').classList.add('visible');
    document.getElementById('newTaskText').focus();
}

function addTask() {
    const phaseId = document.getElementById('newTaskPhase').value;
    const text = document.getElementById('newTaskText').value.trim();
    const assignee = document.getElementById('newTaskAssignee').value.trim().replace('@', '') || null;
    if (!text) { showToast('Enter a task', 'error'); return; }

    const task = { id: genId(), text, done: false, done_at: null, assignee };
    const phase = state.current.phases.find(p => p.id === phaseId);
    if (phase) phase.tasks.push(task);

    state.current.updated_at = new Date().toISOString();
    const summary = state.roadmaps.find(r => r.id === state.current.id);
    if (summary) {
        summary.task_count = state.current.phases.reduce((s, p) => s + p.tasks.length, 0);
    }
    saveRoadmaps();
    hideModals();
    renderRoadmap();
    showToast('Task added', 'success');
}

let deleteTarget = null;
function confirmDelete(id) { deleteTarget = id; document.getElementById('deleteModal').classList.add('visible'); }
function deleteConfirmedRoadmap() {
    if (!deleteTarget) return;
    state.roadmaps = state.roadmaps.filter(r => r.id !== deleteTarget);
    saveRoadmaps();
    hideModals();
    if (state.current?.id === deleteTarget) { showView('dashboard'); state.current = null; }
    showToast('Roadmap deleted', 'success');
    deleteTarget = null;
}

// --- Share / Export ---
function showShareModal() {
    const id = state.current?.id;
    if (!id) return;
    const url = `${location.origin}${location.pathname}?roadmap=${id}`;
    document.getElementById('shareLink').value = url;
    document.getElementById('shareModal').classList.add('visible');
}

function copyShareLink() {
    document.getElementById('shareLink').select();
    document.execCommand('copy');
    showToast('Link copied!', 'success');
}

function showExportModal() {
    if (!state.current) return;
    document.getElementById('exportModal').classList.add('visible');
}

function exportJSON() {
    download(state.current.title + '.json', JSON.stringify(state.current, null, 2), 'application/json');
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

function exportAllData() {
    const all = JSON.stringify(state.roadmaps, null, 2);
    download('roadmapit-backup-' + new Date().toISOString().slice(0, 10) + '.json', all, 'application/json');
    showToast('All data exported', 'success');
}

function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}

function hideModals() {
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('visible'));
}

function resetCreateForm() {
    document.getElementById('conversationInput').value = '';
    state.uploadedText = '';
    state.uploadedAudio = null;
    document.getElementById('fileTextInput').value = '';
    document.getElementById('fileAudioInput').value = '';
    document.getElementById('textFilePreview').classList.add('hidden');
    document.getElementById('audioFilePreview').classList.add('hidden');
    state.apiKey = localStorage.getItem('roadmapit_apikey') || '';
    document.getElementById('aiKeyInput').value = state.apiKey;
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

function showToast(msg, type = 'success') {
    const wrap = document.getElementById('toastWrap');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i data-lucide="${type === 'success' ? 'check-circle' : 'alert-circle'}"></i><span>${escHtml(msg)}</span>`;
    wrap.appendChild(toast);
    lucide.createIcons();
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(20px)';
        setTimeout(() => toast.remove(), 200);
    }, 3000);
}
