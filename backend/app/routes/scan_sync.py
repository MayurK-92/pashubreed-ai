import base64
import binascii
from io import BytesIO
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from PIL import Image
from pydantic import BaseModel, Field

from app.routes.auth import current_account, database, require_json

router = APIRouter(prefix="/api/scans")


class Prediction(BaseModel):
    breed_id: str = Field(max_length=80)
    breed_name: str = Field(max_length=100)
    confidence: float = Field(ge=0, le=1)


class Output(BaseModel):
    request_id: str = Field(max_length=100)
    species: Literal["cattle", "buffalo"]
    status: Literal["ok", "unsure"]
    predictions: list[Prediction] = Field(min_length=1, max_length=3)
    latency_ms: float = Field(ge=0)
    model_version: str = Field(max_length=100)


class ScanInput(BaseModel):
    accountId: str = Field(min_length=1, max_length=64)
    createdAt: int = Field(ge=0, le=253402300799999)
    status: Literal["done", "unsure", "failed"]
    result: Output | None = None
    errorCode: str | None = Field(default=None, max_length=80)
    image: str = Field(max_length=1_500_000)


@router.put("/{scan_id}", status_code=204, dependencies=[Depends(require_json)])
def synchronize(scan_id: UUID, scan: ScanInput, account=Depends(current_account)):
    if scan.accountId != account["id"]:
        raise HTTPException(403, "This scan does not belong to the signed-in account.")
    if (scan.status == "failed" and scan.result is not None) or (
        scan.status != "failed" and (not scan.result or scan.result.status != ("ok" if scan.status == "done" else "unsure"))
    ):
        raise HTTPException(422, "Invalid scan outcome.")
    try:
        image = base64.b64decode(scan.image, validate=True)
        with Image.open(BytesIO(image)) as decoded:
            if decoded.format != "JPEG" or max(decoded.size) > 1024:
                raise ValueError("Invalid preview")
            decoded.verify()
    except (binascii.Error, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, "Invalid scan image.") from None
    with database() as db:
        db.execute(
            "INSERT INTO centralized_scans VALUES (?,?,?,?,?,?,?) ON CONFLICT(account_id,scan_id) DO NOTHING",
            (account["id"], str(scan_id), scan.createdAt, scan.status,
             scan.result.model_dump_json() if scan.result else None, scan.errorCode, image),
        )
    return Response(status_code=204)


@router.get("/requests")
def image_requests(account=Depends(current_account)):
    with database() as db:
        return [dict(row) for row in db.execute(
            "SELECT scan_id, notes FROM prediction_reviews WHERE account_id=? AND decision='new_image' "
            "ORDER BY reviewed_at DESC", (account["id"],),
        )]
