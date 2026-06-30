# SignBridge

An AI platform supporting communication and learning for the deaf in Vietnam.

Project submitted for the "Students with creative and startup ideas 2026" competition — Ho Chi Minh City Open University.

## Overview

SignBridge is an Android application that enables two-way communication between deaf and hearing individuals through AI-powered Vietnamese Sign Language recognition, combined with a 3D avatar, a smart chatbot, and an emergency SOS feature.

9 main modules: Camera Recognition · Text Simplifier · Sign Dictionary · Text to Sign · South ↔ North Sign Translation · Learning Flashcards · AI Chatbot · Emergency SOS · Usage Analytics (B2B).

See the full Use Cases and specifications in `docs/use-cases.md`, and the ERD diagram in `docs/erd.md`.

## Directory Structure

```text
signbridge/
├── android-app/       # Android application  — Frontend Dev
├── backend/           # API server  — Backend Dev
├── ai-pipeline/       # AI model train/export scripts — AI Dev
├── docs/              # ERD, Use Cases, API specs, wireframes
└── .github/workflows/ # CI/CD


Each sub-directory contains its own README with detailed setup instructions for that specific component.

## Tech Stack

| Component | Technology |
| --- | --- |
| Mobile | Kotlin, Jetpack Compose, CameraX, Filament (3D avatar rendering) |
| Backend | FastAPI, PostgreSQL, SQLAlchemy, Alembic |
| AI — Camera Recognition | MediaPipe Hands + TensorFlow Lite |
| AI — Text Simplifier / North-South Translation | PyTorch + PhoBERT / mBART |
| AI — Chatbot | Gemini API |
| Avatar pipeline | Blender + retargeting script (MediaPipe → skeleton) |
| Storage | Cloudinary (videos, .glb animations) |
| Hosting | VinaHost (web/APK), Render.com (backend) |

## Quick Start

### Environment Requirements

See detailed version requirements in `docs/environment-setup.md`. Summary:

* Android Studio (latest version, Stable channel)
* JDK 17
* Python 3.11
* PostgreSQL 16 (local or Docker)
* Git

### Clone & Setup

```bash
git clone [https://github.com/thuttat/signbridge](https://github.com/thuttat/signbridge)<org>/signbridge.git
cd signbridge

# Android — open the android-app/ folder using Android Studio
# Backend
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env       # then fill in the real values
alembic upgrade head
uvicorn app.main:app --reload

# AI pipeline
cd ../ai-pipeline
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

```

## Team

| Name | Role | Responsibilities |
| --- | --- | --- |
| Trịnh Thị Anh Thư| Frontend Dev/Lead Team | Android app, UI/UX |
| Lê Hoàng Bảo Trân| AI Dev | AI Pipeline, project coordination |
| Nguyễn Triệu Duy| Backend Dev | FastAPI, database, Gemini integration |
| Hà Kim Yến | Management | User research, business plan |
| Nguyễn Huỳnh Thụy Vy | Marketing | Market analysis, communications |

## Contact

SOL Sign Language Club — Ho Chi Minh City Open University (dataset partner).

```

```
