"""
Roadmap It — FastAPI backend with AI summarization
"""
import json, uuid, os, tempfile, httpx, re
from datetime import datetime
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn

app = FastAPI(title="Roadmap It API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)
ROADMAPS_FILE = DATA_DIR / "roadmaps.json"

def load_roadmaps():
    if not ROADMAPS_FILE.exists(): return {}
    try:
        with open(ROADMAPS_FILE, 'r', encoding='utf-8') as f: return json.load(f)
    except: return {}

def save_roadmaps(data):
    with open(ROADMAPS_FILE, 'w', encoding='utf-8') as f: json.dump(data, f, indent=2, ensure_ascii=False)

class Task(BaseModel):
    id: str; text: str; done: bool = False; done_at: Optional[str] = None; assignee: Optional[str] = None

class Phase(BaseModel):
    id: str; name: str; tasks: list = []

class RoadmapCreate(BaseModel):
    title: str; phases: list; raw_text: Optional[str] = None

class RoadmapUpdate(BaseModel):
    title: Optional[str] = None; phases: Optional[list] = None

class TaskUpdate(BaseModel):
    done: bool; done_at: Optional[str] = None

static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    from fastapi.staticfiles import StaticFiles
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

@app.get("/")
async def root():
    index_file = static_dir / "index.html"
    if index_file.exists(): return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="index.html not found")

@app.get("/api")
async def api_info(): return {"name": "Roadmap It API", "version": "2.0"}

@app.get("/api/roadmaps", response_model=list)
async def list_roadmaps():
    data = load_roadmaps()
    return [{"id": rid, "title": r.get("title", "Untitled"), "created_at": r.get("created_at"),
             "updated_at": r.get("updated_at"),
             "task_count": sum(len(p.get("tasks", [])) for p in r.get("phases", [])),
             "done_count": sum(t.get("done", 0) for p in r.get("phases", []) for t in p.get("tasks", []))}
            for rid, r in data.items()]

@app.post("/api/roadmaps", response_model=dict)
async def create_roadmap(body: RoadmapCreate):
    rid = str(uuid.uuid4())[:8]
    now = datetime.utcnow().isoformat() + "Z"
    roadmap = {"title": body.title, "created_at": now, "updated_at": now, "phases": body.phases}
    data = load_roadmaps(); data[rid] = roadmap; save_roadmaps(data)
    return {"id": rid, **roadmap}

@app.get("/api/roadmaps/{rid}", response_model=dict)
async def get_roadmap(rid: str):
    data = load_roadmaps()
    if rid not in data: raise HTTPException(status_code=404, detail="Not found")
    return {"id": rid, **data[rid]}

@app.put("/api/roadmaps/{rid}", response_model=dict)
async def update_roadmap(rid: str, body: RoadmapUpdate):
    data = load_roadmaps()
    if rid not in data: raise HTTPException(status_code=404, detail="Not found")
    r = data[rid]
    if body.title is not None: r["title"] = body.title
    if body.phases is not None: r["phases"] = body.phases
    r["updated_at"] = datetime.utcnow().isoformat() + "Z"
    data[rid] = r; save_roadmaps(data)
    return {"id": rid, **r}

@app.delete("/api/roadmaps/{rid}")
async def delete_roadmap(rid: str):
    data = load_roadmaps()
    if rid not in data: raise HTTPException(status_code=404, detail="Not found")
    del data[rid]; save_roadmaps(data)
    return {"deleted": True}

@app.post("/api/roadmaps/{rid}/tasks", response_model=dict)
async def add_task(rid: str, task: Task):
    data = load_roadmaps()
    if rid not in data: raise HTTPException(status_code=404, detail="Not found")
    r, t = data[rid], task.model_dump()
    if r["phases"]: r["phases"][0]["tasks"].append(t)
    else: r["phases"] = [{"id": str(uuid.uuid4()), "name": "General", "tasks": [t]}]
    r["updated_at"] = datetime.utcnow().isoformat() + "Z"
    data[rid] = r; save_roadmaps(data)
    return t

@app.patch("/api/roadmaps/{rid}/phases/{phid}/tasks/{tid}", response_model=dict)
async def update_task(rid: str, phid: str, tid: str, body: TaskUpdate):
    data = load_roadmaps()
    if rid not in data: raise HTTPException(status_code=404, detail="Not found")
    for phase in data[rid]["phases"]:
        if phase["id"] == phid:
            for task in phase["tasks"]:
                if task["id"] == tid:
                    task["done"] = body.done; task["done_at"] = body.done_at
                    data[rid]["updated_at"] = datetime.utcnow().isoformat() + "Z"
                    save_roadmaps(data); return task
    raise HTTPException(status_code=404, detail="Task not found")

# --- AI Summarization ---
async def ai_summarize(text: str, api_key: str, provider: str = "groq") -> dict:
    system_prompt = """You are a project planning assistant. Analyze the given conversation/text and extract actionable roadmap items.

Output ONLY valid JSON (no markdown, no explanation):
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
- Use null for assignee if no one is mentioned"""

    user_prompt = f"Analyze this and create a roadmap:\n\n{text[:8000]}"

    if provider == "groq":
        url, model = "https://api.groq.com/openai/v1/chat/completions", "llama-3.3-70b-versatile"
    else:
        raise HTTPException(status_code=400, detail="Unknown provider")

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {"model": model, "messages": [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt}
    ], "temperature": 0.2, "max_tokens": 2000}

    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(url, json=payload, headers=headers)

    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"AI API error: {resp.text}")

    content = resp.json()["choices"][0]["message"]["content"].strip()
    json_match = re.search(r'\{[\s\S]*\}', content)
    if not json_match: raise HTTPException(status_code=500, detail="Could not parse AI response")

    parsed = json.loads(json_match.group())
    for phase in parsed.get("phases", []):
        phase["id"] = str(uuid.uuid4())[:8]
        for task in phase.get("tasks", []):
            task["id"] = str(uuid.uuid4())[:8]
            task["done"] = False; task["done_at"] = None
    return parsed

@app.post("/api/summarize")
async def summarize_endpoint(text: str = Form(...), api_key: str = Form(""), provider: str = Form("groq")):
    if not text.strip(): raise HTTPException(status_code=400, detail="No text provided")
    if api_key and len(api_key) > 10:
        try: return await ai_summarize(text, api_key, provider)
        except HTTPException: raise
        except Exception as e: raise HTTPException(status_code=500, detail=f"Summarization failed: {str(e)}")
    else:
        from roadmap_parser import parse_conversation, generate_title
        result = parse_conversation(text)
        return {"title": generate_title(text), "phases": result["phases"], "summary": ""}

@app.post("/api/transcribe")
async def transcribe_audio(file: UploadFile = File(...)):
    api_key = os.environ.get("OPENAI_API_KEY", "")
    if not api_key: raise HTTPException(status_code=503, detail="OPENAI_API_KEY not set")
    suffix = "." + (file.filename.split(".")[-1] if "." in (file.filename or "") else "mp3")
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        content = await file.read(); tmp.write(content); tmp_path = tmp.name
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            with open(tmp_path, "rb") as f:
                files = {"file": (file.filename or "audio.mp3", f, file.content_type or "audio/mpeg")}
                resp = await client.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    files=files, data={"model": "whisper-1"},
                    headers={"Authorization": f"Bearer {api_key}"}
                )
        if resp.status_code != 200: raise HTTPException(status_code=502, detail="Transcription failed")
        return {"text": resp.json().get("text", "")}
    finally:
        os.unlink(tmp_path)

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 8000)))
