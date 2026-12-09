import hashlib
import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

from app.inference import BREEDS
from app.routes.auth import current_account, database, require_json

router = APIRouter(prefix="/api/registrations")


class AnimalDetails(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    animalId: str = Field(max_length=100)
    sex: str = Field(pattern=r"^(Female|Male)$")
    age: str = Field(pattern=r"^[0-9]{1,9}$")
    owner: str = Field(min_length=1, max_length=100)
    mobile: str = Field(pattern=r"^[0-9]{10}$")
    earTag: str = Field(max_length=100)
    village: str = Field(min_length=1, max_length=100)
    state: str = Field(min_length=1, max_length=100)
    district: str = Field(min_length=1, max_length=100)
    notes: str = Field(max_length=1000)


class Registration(BaseModel):
    breed_id: str
    details: AnimalDetails
    version: str | None = Field(default=None, max_length=64)


def registration_version(breed_id: str, details_json: str, archived: int = 0) -> str:
    return hashlib.sha256(json.dumps([breed_id, details_json, archived]).encode()).hexdigest()


@router.get("/{scan_id}")
def get_registration(scan_id: UUID, response: Response, account=Depends(current_account)):
    response.headers["Cache-Control"] = "no-store"
    with database() as db:
        row = db.execute(
            "SELECT r.*, COALESCE(m.archived,0) AS archived FROM animal_registrations r "
            "LEFT JOIN registration_metadata m ON r.id=m.registration_id WHERE r.account_id=? AND r.scan_id=?",
            (account["id"], str(scan_id)),
        ).fetchone()
    if not row:
        return None
    return {"id": row["id"], "breed_id": row["breed_id"], "details": json.loads(row["details_json"]),
            "version": registration_version(row["breed_id"], row["details_json"], row["archived"]),
            "archived": bool(row["archived"])}


@router.put("/{scan_id}", dependencies=[Depends(require_json)])
def save_registration(scan_id: UUID, registration: Registration, account=Depends(current_account)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute(
            "SELECT r.breed_id,r.details_json,COALESCE(m.archived,0) archived FROM animal_registrations r "
            "LEFT JOIN registration_metadata m ON r.id=m.registration_id WHERE r.account_id=? AND r.scan_id=?",
            (account["id"], str(scan_id)),
        ).fetchone()
        if previous and previous["archived"]:
            raise HTTPException(409, "This registration has been archived by an administrator.")
        details = registration.details.model_dump_json()
        if previous and registration.version is not None and (
            registration.version != registration_version(previous["breed_id"], previous["details_json"])
            and (registration.breed_id, details) != (previous["breed_id"], previous["details_json"])
        ):
            raise HTTPException(409, "This registration changed elsewhere. Reopen it before saving.")
        if registration.breed_id not in BREEDS and not db.execute(
            "SELECT 1 FROM breed_overrides WHERE breed_id=? AND archived=0", (registration.breed_id,),
        ).fetchone():
            raise HTTPException(422, "Select a supported breed.")
        row = db.execute(
            "INSERT INTO animal_registrations VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT(account_id, scan_id) DO UPDATE SET "
            "breed_id = excluded.breed_id, details_json = excluded.details_json RETURNING id",
            (str(uuid4()), account["id"], str(scan_id), registration.breed_id,
             details),
        ).fetchone()
    return {"id": row["id"]}
