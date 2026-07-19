"""
Roadmap It — FastAPI backend server
"""
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import os

# OpenAI API key for Whisper transcription
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")

app = FastAPI(title="Roadmap It")

# Data directory
DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)
ROADMAPS_FILE = DATA_DIR / "roadmaps.json"


def load_roadmaps() -> dict:
    """Load roadmaps from JSON file."""
    if not ROADMAPS_FILE.exists():
        return {}
    try:
        with open(ROADMAPS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (json.JSONDecodeError, IOError):
        return {}


def save_roadmaps(data: dict) -> None:
    """Save roadmaps to JSON file."""
    with open(ROADMAPS_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


# Pydantic models
class Task(BaseModel):
    id: str
    text: str
    done: bool = False
    done_at: Optional[str] = None
    assignee: Optional[str] = None


class Phase(BaseModel):
    id: str
    name: str
    tasks: List[Task] = []


class RoadmapCreate(BaseModel):
    title: str
    phases: List[Phase]


class RoadmapUpdate(BaseModel):
    title: Optional[str] = None
    phases: Optional[List[Phase]] = None


class TaskUpdate(BaseModel):
    done: bool
    done_at: Optional[str] = None


# Serve static files
static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


@app.get("/")
async def root():
    """Serve the main HTML file."""
    index_file = static_dir / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="index.html not found")


@app.post("/api/transcribe")
async def transcribe_audio(file: UploadFile = File(...)):
    """Transcribe audio file using OpenAI Whisper."""
    if not OPENAI_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Transcription unavailable — OPENAI_API_KEY not set"
        )
    
    # Save temp file
    import tempfile
    import httpx
    
    suffix = "." + (file.filename.split(".")[-1] if "." in file.filename else "mp3")
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name
    
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            with open(tmp_path, "rb") as f:
                files = {"file": (file.filename or "audio.mp3", f, file.content_type or "audio/mpeg")}
                data = {"model": "whisper-1"}
                headers = {"Authorization": f"Bearer {OPENAI_API_KEY}"}
                resp = await client.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    files=files,
                    data=data,
                    headers=headers
                )
        
        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail="Transcription service error: " + resp.text)
        
        result = resp.json()
        return {"text": result.get("text", "")}
    finally:
        os.unlink(tmp_path)


@app.get("/api")
async def api_info():
    """API info."""
    return {"name": "Roadmap It API", "version": "1.0.0"}


@app.get("/api/roadmaps", response_model=List[dict])
async def list_roadmaps():
    """List all saved roadmaps."""
    data = load_roadmaps()
    return [
        {
            "id": rid,
            "title": r.get("title", "Untitled"),
            "created_at": r.get("created_at"),
            "updated_at": r.get("updated_at"),
            "task_count": sum(len(p["tasks"]) for p in r.get("phases", [])),
            "done_count": sum(t["done"] for p in r.get("phases", []) for t in p.get("tasks", []))
        }
        for rid, r in data.items()
    ]


@app.post("/api/roadmaps", response_model=dict)
async def create_roadmap(roadmap: RoadmapCreate):
    """Create a new roadmap."""
    rid = str(uuid.uuid4())[:8]
    now = datetime.utcnow().isoformat() + "Z"
    
    roadmap_data = {
        "title": roadmap.title,
        "created_at": now,
        "updated_at": now,
        "phases": [p.model_dump() for p in roadmap.phases]
    }
    
    data = load_roadmaps()
    data[rid] = roadmap_data
    save_roadmaps(data)
    
    return {"id": rid, **roadmap_data}


@app.get("/api/roadmaps/{roadmap_id}", response_model=dict)
async def get_roadmap(roadmap_id: str):
    """Get a roadmap by ID."""
    data = load_roadmaps()
    if roadmap_id not in data:
        raise HTTPException(status_code=404, detail="Roadmap not found")
    return {"id": roadmap_id, **data[roadmap_id]}


@app.put("/api/roadmaps/{roadmap_id}", response_model=dict)
async def update_roadmap(roadmap_id: str, update: RoadmapUpdate):
    """Update a roadmap."""
    data = load_roadmaps()
    if roadmap_id not in data:
        raise HTTPException(status_code=404, detail="Roadmap not found")
    
    roadmap = data[roadmap_id]
    
    if update.title is not None:
        roadmap["title"] = update.title
    if update.phases is not None:
        roadmap["phases"] = [p.model_dump() for p in update.phases]
    
    roadmap["updated_at"] = datetime.utcnow().isoformat() + "Z"
    data[roadmap_id] = roadmap
    save_roadmaps(data)
    
    return {"id": roadmap_id, **roadmap}


@app.delete("/api/roadmaps/{roadmap_id}")
async def delete_roadmap(roadmap_id: str):
    """Delete a roadmap."""
    data = load_roadmaps()
    if roadmap_id not in data:
        raise HTTPException(status_code=404, detail="Roadmap not found")
    
    del data[roadmap_id]
    save_roadmaps(data)
    
    return {"deleted": True, "id": roadmap_id}


@app.post("/api/roadmaps/{roadmap_id}/tasks", response_model=dict)
async def add_task(roadmap_id: str, task: Task):
    """Add a task to a roadmap."""
    data = load_roadmaps()
    if roadmap_id not in data:
        raise HTTPException(status_code=404, detail="Roadmap not found")
    
    roadmap = data[roadmap_id]
    
    # Add to first phase or create a phase
    if roadmap["phases"]:
        roadmap["phases"][0]["tasks"].append(task.model_dump())
    else:
        roadmap["phases"] = [{
            "id": str(uuid.uuid4()),
            "name": "General",
            "tasks": [task.model_dump()]
        }]
    
    roadmap["updated_at"] = datetime.utcnow().isoformat() + "Z"
    data[roadmap_id] = roadmap
    save_roadmaps(data)
    
    return task.model_dump()


@app.patch("/api/roadmaps/{roadmap_id}/phases/{phase_id}/tasks/{task_id}", response_model=dict)
async def update_task(roadmap_id: str, phase_id: str, task_id: str, update: TaskUpdate):
    """Update a task (mark done/undone)."""
    data = load_roadmaps()
    if roadmap_id not in data:
        raise HTTPException(status_code=404, detail="Roadmap not found")
    
    roadmap = data[roadmap_id]
    
    for phase in roadmap["phases"]:
        if phase["id"] == phase_id:
            for task in phase["tasks"]:
                if task["id"] == task_id:
                    task["done"] = update.done
                    task["done_at"] = update.done_at
                    roadmap["updated_at"] = datetime.utcnow().isoformat() + "Z"
                    data[roadmap_id] = roadmap
                    save_roadmaps(data)
                    return task
    
    raise HTTPException(status_code=404, detail="Task not found")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
