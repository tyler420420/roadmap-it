# Roadmap It

Transform conversation threads and audio recordings into visual team roadmaps.

## Features
- Paste text or upload audio to generate a roadmap
- Tasks auto-detected from chat, meeting notes, task lists
- Phase grouping (Phase 1, Week 2, etc.)
- Click "Mark Done" to track progress
- Share roadmaps via link
- Export as JSON or Markdown

## Setup

```bash
pip install -r requirements.txt
python main.py
```

Open http://localhost:8000

## Deployment

Deployed on Railway. Connect your GitHub repo and Railway will auto-deploy.

### Environment Variables
- `OPENAI_API_KEY` — required for audio transcription (Whisper API)
