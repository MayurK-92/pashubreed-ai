from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok"]
    model_version: str


@router.get("/api/health")
def health(request: Request) -> Health:
    model = getattr(request.app.state, "model", None)
    return Health(status="ok", model_version=model.card["model_version"] if model else "not-loaded")
