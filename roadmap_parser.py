"""
Roadmap Parser — extracts tasks and phases from raw conversation text.
"""
import re
import uuid
from typing import List, Dict, Any


# Keywords that signal an action item
ACTION_PATTERNS = [
    r'\bTODO[:\s]',
    r'\bTODO\b',
    r'\[\s*\]',            # [ ]
    r'\(\s*\)',            # ( )
    r'\bneed to\b',
    r'\bshould\b',
    r'\bmust\b',
    r'\bhave to\b',
    r'\bgoing to\b',
    r'\bwill\b',
    r'\bwe\'ll\b',
    r'\bI\'ll\b',
    r'\baction item\b',
    r'\btask[:\s]',
    r'\bitem[:\s]',
    r'^[\-\•\*]\s+',       # bullet points
    r'^\d+[\.\)]\s+',      # numbered items
    r'\bdeadline\b',
    r'\bby friday\b',
    r'\bby monday\b',
    r'\bthis week\b',
    r'\bnext week\b',
]

# Phrase patterns that indicate a phase/section header
PHASE_PATTERNS = [
    r'^(phase\s*\d+)',
    r'^(step\s*\d+)',
    r'^(milestone\s*\d+)',
    r'^(sprint\s*\d+)',
    r'^([A-Z][A-Z\s]{3,}:)',  # ALL CAPS followed by colon
    r'^(##\s+.+)',            # markdown h2
    r'^(###\s+.+)',           # markdown h3
    r'^(week\s*\d+)',
    r'^(day\s*\d+)',
]

ASSIGNEE_PATTERN = r'@(\w+)'
MARKER_PATTERN = r'^(phase|step|milestone|sprint|week|day)[\s:]*(\d+)?[\s:]*'


def is_phase_header(line: str) -> bool:
    """Check if a line looks like a phase/section header."""
    line_stripped = line.strip()
    if not line_stripped:
        return False
    
    # Empty or very short lines aren't phases
    if len(line_stripped) < 3:
        return False
    
    # Lines that are clearly task items aren't phases
    task_indicators = ['[ ]', '( )', 'todo:', 'need to', 'should', 'must', '- [ ]', '✓']
    for indicator in task_indicators:
        if indicator in line_stripped.lower():
            return False
    
    # Check phase patterns
    for pattern in PHASE_PATTERNS:
        if re.search(pattern, line_stripped, re.IGNORECASE):
            return True
    
    # ALL CAPS lines that are reasonably short (likely a header, not a sentence)
    if line_stripped.isupper() and 3 < len(line_stripped) < 50 and not line_stripped.endswith('.'):
        return True
    
    return False


def is_action_item(line: str) -> bool:
    """Check if a line contains an action item."""
    line_lower = line.lower().strip()
    if not line_lower or len(line_lower) < 5:
        return False
    
    for pattern in ACTION_PATTERNS:
        if re.search(pattern, line, re.IGNORECASE):
            return True
    
    # Imperative sentence check (starts with verb)
    imperative_verbs = [
        'create', 'build', 'design', 'develop', 'write', 'review', 'update',
        'fix', 'add', 'remove', 'change', 'set up', 'launch', 'ship',
        'finish', 'complete', 'test', 'deploy', 'contact', 'schedule',
        'prepare', 'organize', 'plan', 'research', 'analyze', 'define',
        'implement', 'integrate', 'configure', 'install', 'setup'
    ]
    
    words = line_lower.split()
    if words and words[0].rstrip('.,;:') in imperative_verbs:
        return True
    
    return False


def extract_assignee(line: str) -> str | None:
    """Extract @mention assignee from a line."""
    match = re.search(ASSIGNEE_PATTERN, line)
    return match.group(1) if match else None


def clean_task_text(line: str) -> str:
    """Clean up task text for display."""
    # Remove checkbox markers
    text = re.sub(r'^[\-\•\*]\s*', '', line)
    text = re.sub(r'^\d+[\.\)]\s*', '', text)
    text = re.sub(r'\[\s*\]', '', text)
    text = re.sub(r'\(\s*\)', '', text)
    text = re.sub(r'^TODO:?\s*', '', text, flags=re.IGNORECASE)
    text = re.sub(r'^task:?\s*', '', text, flags=re.IGNORECASE)
    text = re.sub(r'^action item:?\s*', '', text, flags=re.IGNORECASE)
    
    # Trim whitespace
    text = text.strip()
    
    # Capitalize if it doesn't start with a capital letter
    if text and text[0].islower():
        text = text[0].upper() + text[1:]
    
    return text


def parse_conversation(text: str) -> Dict[str, Any]:
    """
    Parse conversation text into a roadmap structure.
    Returns { phases: [{ name, tasks: [{ id, text, done, assignee }] }] }
    """
    lines = text.split('\n')
    
    current_phase = "General"
    phases = {}
    all_tasks = []
    
    for line in lines:
        line_stripped = line.strip()
        
        if not line_stripped:
            continue
        
        # Check if this is a phase header
        if is_phase_header(line_stripped):
            # Clean up the phase name
            phase_name = line_stripped
            # Remove markdown syntax
            phase_name = re.sub(r'^#+\s*', '', phase_name)
            # Remove trailing colon
            phase_name = phase_name.rstrip(':').strip()
            # Title case
            phase_name = phase_name.title()
            
            if phase_name.lower() not in ['', 'general']:
                current_phase = phase_name
            
            if current_phase not in phases:
                phases[current_phase] = []
            continue
        
        # Check if this is an action item
        if is_action_item(line_stripped):
            task_text = clean_task_text(line_stripped)
            assignee = extract_assignee(line_stripped)
            
            if task_text and len(task_text) > 3:
                task = {
                    'id': str(uuid.uuid4()),
                    'text': task_text,
                    'done': False,
                    'done_at': None,
                    'assignee': assignee
                }
                
                if current_phase not in phases:
                    phases[current_phase] = []
                phases[current_phase].append(task)
                all_tasks.append(task)
    
    # If no phases were detected, put everything in "General"
    if not phases:
        phases['General'] = all_tasks if all_tasks else []
    
    # Convert phases dict to sorted list
    result_phases = []
    for phase_name in phases:
        result_phases.append({
            'id': str(uuid.uuid4()),
            'name': phase_name,
            'tasks': phases[phase_name]
        })
    
    # Sort phases by name (General first, then alphabetically)
    result_phases.sort(key=lambda p: (0 if p['name'] == 'General' else 1, p['name']))
    
    return {
        'phases': result_phases
    }


def generate_title(text: str) -> str:
    """Generate a title from the conversation text."""
    lines = [l.strip() for l in text.split('\n') if l.strip()]
    
    if not lines:
        return "Untitled Roadmap"
    
    # Try to find a good title candidate
    for line in lines[:5]:
        # Skip short lines and action items
        if len(line) < 10 or is_action_item(line):
            continue
        # Skip lines that are mostly numbers
        if sum(c.isdigit() for c in line) / len(line) > 0.3:
            continue
        
        # Clean and titleize
        title = line.strip()
        if len(title) > 60:
            title = title[:57] + '...'
        
        # Remove common prefixes
        title = re.sub(r'^(meeting|notes|transcript|chat|conversation)[:\s]*', '', title, flags=re.IGNORECASE)
        
        return title.title() if title else "Untitled Roadmap"
    
    return "Untitled Roadmap"


if __name__ == '__main__':
    # Test with sample conversation
    sample = """
    Phase 1: Discovery
    
    We need to research what competitors are charging
    TODO: Define our MVP features
    - Interview 5 potential users
    should create a survey
    
    Phase 2: Build
    
    build the backend API first
    Design UI mockups in Figma
    I'll set up the CI/CD pipeline
    """
    
    result = parse_conversation(sample)
    print("Phases:", len(result['phases']))
    for phase in result['phases']:
        print(f"\n{phase['name']} ({len(phase['tasks'])} tasks):")
        for task in phase['tasks']:
            print(f"  - {task['text']} (assignee: {task['assignee']})")
