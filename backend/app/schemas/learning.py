import uuid
from datetime import datetime
from typing import Optional

from app.schemas.catalog import MotionOut
from app.schemas.common import CamelModel


class LearningOption(CamelModel):
    sign_id: str
    word: str


class LearningVideo(CamelModel):
    sign_id: str
    sign_key: str
    region: str
    video_url: str


class LearningQuestion(CamelModel):
    sign_id: str                    
    motion: Optional[MotionOut] = None
    video: Optional[LearningVideo] = None
    options: list[LearningOption]   


class AnswerReq(CamelModel):
    sign_id: uuid.UUID
    selected_sign_id: uuid.UUID


class AnswerOut(CamelModel):
    correct: bool
    correct_sign_id: str
    correct_count: int
    incorrect_count: int


class ReviewReq(CamelModel):
    sign_id: uuid.UUID
    remembered: bool


class ReviewOut(CamelModel):
    sign_id: str
    remembered: bool
    last_reviewed_at: datetime


class ProgressItem(CamelModel):
    sign_id: str
    word: str
    correct_count: int
    incorrect_count: int
    remembered: bool
    last_reviewed_at: Optional[datetime] = None


class ProgressSummary(CamelModel):
    total_signs: int
    studied_signs: int
    remembered_signs: int
    correct_answers: int
    incorrect_answers: int
