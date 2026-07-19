# Roadmap It — SPEC.md

## Concept & Vision

Roadmap It transforms chaotic conversation threads (Slack chats, meeting notes, voice recordings) into clean, visual roadmaps that teams can actually use. Drop in a messy transcript, get a structured plan. Everyone clicks "done" as they work, and the team stays in sync. It feels like a polished productivity tool — not a prototype.

**Core thesis:** Most project plans start as a Slack thread or a voice memo. They die there. Roadmap It rescues them.

## Design Language

**Aesthetic:** Dark productivity tool — think Linear, Notion dark mode. Professional, minimal chrome, lets the roadmap breathe.

**Colors:**
- Background: `#0d1117` (deep dark)
- Surface: `#161b22` (card backgrounds)
- Border: `#30363d` (subtle dividers)
- Primary: `#58a6ff` (blue accent — actions, links)
- Success: `#3fb950` (green — completed tasks)
- Warning: `#d29922` (amber — in-progress)
- Text primary: `#e6edf3`
- Text secondary: `#8b949e`

**Typography:**
- Headings: Inter (Google Fonts), bold
- Body: Inter, regular
- Monospace accents: JetBrains Mono (for task IDs)

**Motion:**
- Task completion: checkbox fills with scale pop (150ms ease-out) + strikethrough slides in
- New task appears: fade + slide down (200ms)
- Phase collapse/expand: height transition (250ms ease)

**Icons:** Lucide icons (CDN) — check, mic, paste, arrow-right, hash

## Layout & Structure

```
┌─────────────────────────────────────────────────────────────┐
│  [Logo] Roadmap It            [New Roadmap] [My Roadmaps ▾] │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  INPUT PANEL (collapsed after parse)                 │   │
│  │  [Paste Text] [Record Audio]                         │   │
│  │  ┌───────────────────────────────────────────────┐  │   │
│  │  │ Paste your conversation here...                │  │   │
│  │  └───────────────────────────────────────────────┘  │   │
│  │  [Parse into Roadmap]                                │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  ROADMAP VIEW                                        │   │
│  │                                                       │   │
│  │  Phase 1: Discovery                    [▼ 2/4 done]  │   │
│  │  ├─ ○ Task 1: Research competitors       [Mark Done]  │   │
│  │  ├─ ✓ Task 2: Define MVP features       [Done ✓]     │   │
│  │  └─ ○ Task 3: User interviews            [Mark Done]   │   │
│  │                                                       │   │
│  │  Phase 2: Build                      [▼ 1/3 done]   │   │
│  │  ├─ ○ Task 4: Design mockups           [Mark Done]   │   │
│  │  ├─ ○ Task 5: Build backend API        [Mark Done]   │   │
│  │  └─ ○ Task 6: Frontend integration     [Mark Done]   │   │
│  │                                                       │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  [Share Roadmap]  [Export]                                 │
└─────────────────────────────────────────────────────────────┘
```

**Responsive:** Single column on mobile, roadmap cards stack vertically.

## Features & Interactions

### 1. Text Input
- Large textarea, placeholder: "Paste your conversation, meeting notes, or task list here..."
- "Parse into Roadmap" button triggers extraction
- After parse, input panel collapses with a toggle to expand again

### 2. Audio Upload / Record
- "Record Audio" button triggers browser's Web Speech API (SpeechRecognition)
- Real-time transcript shown in the textarea as user speaks
- "Stop Recording" ends session
- Fallback: file upload if Speech API unavailable

### 3. Task Extraction Engine
Parses text for action items using these patterns:
- Lines starting with `-`, `•`, `*`, numbers
- Lines containing: "TODO:", "TODO", "[ ]", "( )", "need to", "should", "must", "will", "we'll", "action item", "task:"
- Sentences with verbs in imperative mood (extract subject/predicate)
- Detect phase headers: lines ending with `:` or ALL CAPS lines
- Extract @mentions as assignee candidates

Output: array of `{ phase: string, task: string, assignee?: string }`

### 4. Visual Roadmap
- Vertical timeline with connecting line
- Each phase is a collapsible section
- Each task has:
  - Circular checkbox (empty → green check on complete)
  - Task text (strikethrough when done)
  - "Mark Done" / "Done ✓" button
  - Completion timestamp shown after done
- Progress bar per phase + overall

### 5. Team Sync (Local-first)
- Roadmap saved to localStorage with unique ID
- "Share Roadmap" generates a URL with the roadmap ID embedded
- Opening shared URL loads that roadmap
- For MVP: single-user local storage. "Team" = same browser/device.

### 6. Export
- "Export" button downloads roadmap as:
  - JSON (full data)
  - Markdown (readable checklist)

### Edge Cases
- Empty input: show inline error "Paste some text or record audio first"
- No tasks found: show "No action items detected. Try pasting more detailed notes."
- Very long roadmap: virtual scroll if >50 tasks (show 20 at a time)

## Component Inventory

### TopNav
- Logo + app name (left)
- "New Roadmap" button (creates fresh state)
- "My Roadmaps" dropdown (lists saved roadmaps from localStorage)

### InputPanel
- Tab bar: [Paste Text] [Record Audio]
- Textarea (Paste Text tab)
- Recording UI (Record Audio tab): mic icon, timer, live transcript
- "Parse into Roadmap" button (primary blue)
- Collapse toggle after parse

### PhaseCard
- Header: phase name + progress badge (`2/4 done`)
- Collapse/expand chevron
- Task list inside

### TaskRow
- Checkbox circle (left)
- Task text (center, flex-grow)
- "Mark Done" button → transitions to "Done ✓" with timestamp
- Hover: subtle background highlight

### ShareModal
- Generated URL in readonly input
- "Copy Link" button
- "Open in new tab" link

### EmptyState
- Shown before any input
- Icon + "Paste a conversation or record audio to get started"

## Technical Approach

**Stack:**
- Backend: Python FastAPI (serves static files + API)
- Frontend: Vanilla HTML/CSS/JS (no framework needed for MVP)
- Storage: JSON files + localStorage (no database)
- Audio: Browser Web Speech API + fallback file upload

**Backend Endpoints:**
```
GET  /                         → serve index.html
GET  /api/roadmaps             → list all saved roadmaps
POST /api/roadmaps             → create new roadmap { title, tasks }
GET  /api/roadmaps/<id>        → get roadmap by ID
PUT  /api/roadmaps/<id>        → update roadmap (mark tasks done)
DELETE /api/roadmaps/<id>      → delete roadmap
POST /api/roadmaps/<id>/tasks  → add task to roadmap
```

**Data Model:**
```json
{
  "id": "uuid",
  "title": "Q3 Product Launch",
  "created_at": "2026-07-19T15:00:00Z",
  "phases": [
    {
      "id": "uuid",
      "name": "Discovery",
      "tasks": [
        {
          "id": "uuid",
          "text": "Research competitor pricing",
          "done": false,
          "done_at": null,
          "assignee": null
        }
      ]
    }
  ]
}
```

**File Structure:**
```
roadmap-it/
├── SPEC.md
├── main.py              # FastAPI server
├── requirements.txt
├── roadmap_parser.py    # Text → tasks extraction logic
├── static/
│   ├── index.html
│   ├── styles.css
│   └── app.js
└── data/
    └── roadmaps.json    # persisted roadmaps
```
